import { addDoc, collection, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from "./mysqlData";
import { db } from "./mysqlData";
import { requireCurrentProfile, requireRole, queryDocToRow, normalizeFirestoreData, dispatchMindTrackEvent } from "./firebaseData";
import { canonicalCollegeName } from "../config/collegeRoster";
import { normalizeReferralNature, validateReferralReason, referralSlipForDisplay } from "../utils/referralFields.mjs";

function refreshReferralViews() {
  dispatchMindTrackEvent("mindtrack:referrals-changed");
  dispatchMindTrackEvent("mindtrack:notifications-changed");
}

export async function listReferrals() {
  const profile = await requireCurrentProfile();
  let q;
  if (profile.role === "super_admin") q = query(collection(db, "referrals"), orderBy("createdAt", "desc"));
  else if (profile.role === "counselor") q = query(collection(db, "referrals"), where("assignedCounselorId", "==", profile.id), orderBy("createdAt", "desc"));
  else q = query(collection(db, "referrals"), where("ownerId", "==", profile.id), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map(queryDocToRow);
}

export async function submitReferral(form, user) {
  const profile = await requireCurrentProfile();
  if (!["teaching", "non_teaching", "faculty", "personnel"].includes(profile.role)) {
    throw new Error("Only Teaching and Non-teaching personnel can submit referrals.");
  }
  const personName = String(form?.personName || "").trim();
  const reason = validateReferralReason(form?.reason);
  const nature = normalizeReferralNature(form?.natureOfProblemCategory, form?.natureOfProblemOther);
  if (personName.length < 2) throw new Error("Referred name is required.");
  if (!String(form?.position || "").trim()) throw new Error("Position is required.");

  const targetDepartment = String(form?.department || profile.department || "").trim();
  const counselorSnap = await getDocs(query(collection(db, "counselorDirectory"), where("active", "==", true)));
  const counselors = counselorSnap.docs.map(row => ({ id: row.id, ...row.data() }))
    .filter(row => canonicalCollegeName(row.department) === canonicalCollegeName(targetDepartment));
  if (counselors.length !== 1) throw new Error("Exactly one active Guidance Counselor must be assigned to the selected college/department.");
  const counselor = counselors[0];

  const slip = {
    yearLevel: form?.personType === "Student" ? String(form?.yearLevel || "").trim() : "",
    age: form?.age ? Number(form.age) : null,
    address: String(form?.address || "").trim(),
    parentGuardian: form?.personType === "Student" ? String(form?.parentGuardian || "").trim() : "",
    natureOfProblem: nature.display,
    natureOfProblemCategory: nature.category,
    natureOfProblemOther: nature.other,
    reasonForReferral: reason,
    actionTaken: String(form?.actionTaken || "").trim(),
    signatureName: String(profile.name || "").trim(),
    position: String(form?.position || "").trim(),
    referrerRole: String(user?.role || profile.role || ""),
    submittedAt: new Date().toISOString(),
  };

  const ref = await addDoc(collection(db, "referrals"), {
    ownerId: profile.id,
    ownerName: profile.name || "",
    referrerId: profile.id,
    referrerName: profile.name || "",
    referrerRole: profile.role,
    personName,
    personType: String(form?.personType || ""),
    department: targetDepartment,
    program: form?.personType === "Student" ? String(form?.program || "").trim() : "",
    contact: String(form?.contact || ""),
    reason,
    natureOfProblemCategory: nature.category,
    natureOfProblemOther: nature.other,
    urgency: String(form?.urgency || "Routine"),
    status: "Received",
    remarks: "",
    actionTaken: "",
    assignedCounselorId: counselor.id,
    assignedCounselorName: counselor.name || "",
    assignedCounselorDepartment: counselor.department || targetDepartment,
    slip,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  refreshReferralViews();
  return ref.id;
}

export async function getReferralSlip(referralId) {
  if (!referralId) throw new Error("Select a referral before opening the slip.");
  const snap = await getDoc(doc(db, "referrals", referralId));
  if (!snap.exists()) return null;
  return referralSlipForDisplay(normalizeFirestoreData(snap.data()));
}

export async function updateReferral(id, status, remarks, actionTaken = "") {
  await requireRole("counselor");
  if (!id) throw new Error("Select a referral before saving.");
  await updateDoc(doc(db, "referrals", id), {
    status: String(status || ""),
    remarks: String(remarks || ""),
    counselorRemarks: String(remarks || ""),
    actionTaken: String(actionTaken || ""),
    updatedAt: serverTimestamp(),
  });
  refreshReferralViews();
  return true;
}

const noteKeys = ["caseHistory", "counselingSessionSummary", "counselorObservation", "recommendations"];

export async function getReferralNotes(referralId) {
  await requireRole("counselor");
  const snap = await getDoc(doc(db, "referralNotes", referralId));
  const result = snap.exists() ? normalizeFirestoreData(snap.data()) : {};
  return Object.fromEntries(noteKeys.map(key => [key, String(result?.[key] ?? "")]));
}

export async function saveReferralNotes(referralId, notes) {
  const reviewer = await requireRole("counselor");
  const expected = Object.fromEntries(noteKeys.map(key => [key, String(notes?.[key] ?? "")]));
  await setDoc(doc(db, "referralNotes", referralId), {
    referralId,
    ...expected,
    updatedById: reviewer.id,
    updatedByName: reviewer.name || "",
    updatedAt: serverTimestamp(),
  }, { merge: true });
  refreshReferralViews();
  return true;
}
