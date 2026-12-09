import { api } from "./api";
import { doc, getDoc, serverTimestamp, setDoc } from "./mysqlData";
import { db } from "./mysqlData";
import { currentUid, requireCurrentProfile } from "./firebaseData";
import { normalizeVacantSlots } from "../utils/studentAvailability.mjs";

export async function getStudentVacantSlots(studentId) {
  if (!studentId) return [];
  const self = await requireCurrentProfile();
  if (self.id !== studentId && self.role !== "super_admin") {
    if (self.role !== "counselor") throw new Error("You are not authorized to view this student's vacant time.");
    const studentSnap = await getDoc(doc(db, "profiles", studentId));
    if (!studentSnap.exists() || studentSnap.data().assignedCounselorId !== self.id) {
      throw new Error("You are not assigned to this student.");
    }
  }
  const snap = await getDoc(doc(db, "studentVacantSlots", studentId));
  return normalizeVacantSlots(snap.exists() ? (snap.data().slots || []) : []);
}

// Use a consultation ID, not a student profile ID, for counselor scheduling.
export async function getCounselingStudentVacantSlots(consultationId) {
  if (!consultationId) throw new Error("Select a counseling request first.");
  const result = await api(`/counseling/${encodeURIComponent(consultationId)}/student-availability`);
  return normalizeVacantSlots(result.slots);
}

export async function saveMyStudentVacantSlots(slots) {
  const profile = await requireCurrentProfile();
  if (profile.role !== "student") throw new Error("Only students may edit their vacant time.");
  const normalized = normalizeVacantSlots(slots);
  await setDoc(doc(db, "studentVacantSlots", currentUid()), { ownerId: currentUid(), slots: normalized, updatedAt: serverTimestamp() }, { merge: true });
  return normalized;
}
