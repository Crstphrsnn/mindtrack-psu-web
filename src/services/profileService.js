import { walkInSessions } from '../utils/walkInSessionsV57.mjs';
import { api } from './api';
import { isAssignedOrFormerCounselorStudent, isRegisteredAssignedOrFormerStudent } from "../utils/collegeCounselorStudentAccess.mjs";
import { collection, getDoc, getDocs, doc, query, where } from "./mysqlData";
import { db } from "./mysqlData";
import { currentUid, queryDocToRow, normalizeFirestoreData, requireCurrentProfile } from "./firebaseData";

export async function listMindTrackAccounts() {
  const self = await requireCurrentProfile();
  if (self.role !== "super_admin" && self.role !== "counselor") {
    return self.disabled === true ? [] : [self];
  }
  if (self.role === "super_admin") {
    const result = await api('/accounts/active');
    const rows = Array.isArray(result.rows) ? result.rows : [];
    rows.accountIssues = result.issues || null;
    return rows;
  }
  // /api/docs/query independently filters authorized current and former students.
  const q = query(collection(db, "profiles"));
  const snap = await getDocs(q);
  return snap.docs.map(queryDocToRow).filter(row =>
    row.disabled !== true && (self.role !== 'counselor' || isRegisteredAssignedOrFormerStudent(row, self))
  );
}

async function rowsFor(collectionName, field, value) {
  const snap = await getDocs(query(collection(db, collectionName), where(field, "==", value)));
  return snap.docs.map(queryDocToRow);
}

export async function getMindTrackProfileBundle(profile) {
  const id = String(profile?.id || "");
  if (!id) throw new Error("Invalid user profile ID.");
  const self = await requireCurrentProfile();
  if (self.role !== "super_admin" && self.role !== "counselor" && self.id !== id) {
    throw new Error("You are not authorized to open this profile.");
  }
  if (self.role === "counselor" && self.id !== id) {
    // Re-read canonical server-authorized profile. Never trust the selected row.
    const live = await getDoc(doc(db, "profiles", id));
    const student = live.exists() ? { id, ...live.data() } : null;
    if (!isAssignedOrFormerCounselorStudent(student, self)) {
      throw new Error("Counselors may open only currently assigned or approved historical student profiles.");
    }
  }

  const [assessments, consultations, sessions, transferRequests, privateSnap, notesSnap, walkIns] = await Promise.all([
    rowsFor("assessments", "ownerId", id),
    rowsFor("consultations", "ownerId", id),
    getDocs(query(collection(db, "counselingSessions"), where("ownerId", "==", id))).then(s => s.docs.map(queryDocToRow)),
    getDocs(query(collection(db, "transferRequests"), where("ownerId", "==", id))).then(s => s.docs.map(queryDocToRow)).catch(() => []),
    self.role === "counselor" && profile.assignedCounselorId !== self.id ? Promise.resolve(null) :
      getDoc(doc(db, "privateProfiles", id)).catch(() => null),
    self.role !== "counselor" || profile.assignedCounselorId !== self.id ? Promise.resolve(null) :
      getDocs(query(collection(db, "counselingNotes"), where("ownerId", "==", id))).catch(() => null),
    ["counselor","super_admin"].includes(self.role) ? rowsFor("individualInventory", "studentId", id) : Promise.resolve([]),
  ]);

  const sessionNotes = notesSnap?.docs?.map(queryDocToRow) || [];
  const privateProfile = privateSnap?.exists?.() ? normalizeFirestoreData(privateSnap.data()) : null;
  const approved = transferRequests.filter(row => ["approved", "accepted", "completed"].includes(String(row.status || "").toLowerCase()));
  const pending = transferRequests.find(row => ["pending", "pending approval", "requested"].includes(String(row.status || "").toLowerCase()));
  const previousCounselorIds = [...new Set([
    ...(Array.isArray(profile.previousCounselorIds) ? profile.previousCounselorIds : []),
    ...approved.map(row => row.requestedById),
  ].filter(Boolean))];

  return {
    assessments,
    consultations,
    sessions,
    walkIns: walkIns.map(row=>({id:row.id,studentId:row.studentId,status:row.status,date:row.date,time:row.time,sessionNumber:row.sessionNumber,sessionLabel:walkInSessions(row).at(-1)?.label})),
    sessionNotes: self.role === "super_admin" ? [] : [...sessionNotes, ...sessions.filter(row => row.privateNotes)],
    privateProfile,
    counselingProfile: {
      assignedCounselorId: profile.assignedCounselorId || "",
      assignedCounselorName: profile.assignedCounselorName || "",
      assignedCounselorDepartment: profile.assignedCounselorDepartment || "",
      transferActive: approved.length > 0,
      previousCounselorIds,
      profileTransferStatus: pending ? "Pending approval" : "",
      transferRequestId: pending?.id || "",
    },
  };
}
