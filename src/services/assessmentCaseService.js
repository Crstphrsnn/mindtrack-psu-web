import { addAssessmentMonth } from "../utils/assessmentCooldown.mjs";
import { deleteDoc, doc, getDoc, runTransaction, serverTimestamp, updateDoc } from "./mysqlData";
import { db } from "./mysqlData";
import { requireRole, dispatchMindTrackEvent } from "./firebaseData";


async function assessmentRef(id) {
  if (!id) throw new Error("Assessment ID is missing.");
  const ref = doc(db, "assessments", id);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Assessment case was not found.");
  return { ref, row: snap.data() };
}

export async function updateAssessmentCase({ assessmentId, status, remarks = "" }) {
  const reviewer = await requireRole("counselor");
  const { ref } = await assessmentRef(assessmentId);
  const cleanStatus = String(status || "").trim();
  const finalStatuses = [
    "Counseling is recommended",
    "Counseling is optional",
    "Counseling can be availed voluntarily",
  ];
  if (!finalStatuses.includes(cleanStatus)) throw new Error("Choose a valid final assessment status.");

  // Finalizing the case and starting the one-month reassessment cooldown MUST be atomic.
  // Never swallow lock errors: doing so can leave assessment eligibility inconsistent.
  const concludedAt = new Date();
  const nextEligibleAt = new Date(addAssessmentMonth(concludedAt));

  await runTransaction(db, async tx => {
    const current = await tx.get(ref);
    if (!current.exists()) throw new Error("Assessment case was not found.");
    const record = current.data();
    if (record.status !== "For review") throw new Error("This assessment has already been finalized.");
    if (!record.ownerId) throw new Error("Assessment has no student owner.");
    const lockRef = doc(db, "assessmentLocks", record.ownerId);
    const lockSnap = await tx.get(lockRef);
    if (!lockSnap.exists()) throw new Error("Assessment eligibility record is missing. Ask the Super Admin to initialize it.");
    const lock = lockSnap.data();
    if (lock.latestAssessmentId && lock.latestAssessmentId !== assessmentId)
      throw new Error("This is not the student's latest assessment; eligibility was not changed.");
    if (lock.status !== "Active")
      throw new Error("The student assessment lock is not active. Please contact the Super Admin.");

    tx.update(ref, {
      status: cleanStatus,
      counselorRemarks: String(remarks || ""),
      reviewed: true,
      reviewedById: reviewer.id,
      reviewedByName: reviewer.name || "",
      reviewedByRole: reviewer.role,
      updatedAt: serverTimestamp(),
    });
    tx.update(lockRef, {
      status: "Cooldown",
      concludedAt: concludedAt.toISOString(),
      nextEligibleAt: nextEligibleAt.toISOString(),
      earlyReassessmentAllowed: false,
      updatedAt: serverTimestamp(),
    });
  });
  dispatchMindTrackEvent("mindtrack:assessments-changed");
  return true;
}

export async function deleteAssessmentCase(assessmentId) {
  await requireRole("super_admin");
  const { ref, row } = await assessmentRef(assessmentId);
  await deleteDoc(ref);
  if (row.ownerId) {
    await updateDoc(doc(db, "assessmentLocks", row.ownerId), {
      status: "Eligible",
      latestAssessmentId: "",
      earlyReassessmentAllowed: true,
      nextEligibleAt: null,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }
  dispatchMindTrackEvent("mindtrack:assessments-changed");
  return true;
}

export async function updateAssessmentCaseRemarks({ assessmentId, remarks = "" }) {
  const reviewer = await requireRole("counselor");
  const { ref } = await assessmentRef(assessmentId);
  await updateDoc(ref, {
    counselorRemarks: String(remarks ?? ""),
    reviewed: true,
    reviewedById: reviewer.id,
    reviewedByName: reviewer.name || "",
    reviewedByRole: reviewer.role,
    updatedAt: serverTimestamp(),
  });
  dispatchMindTrackEvent("mindtrack:assessments-changed");
  return true;
}
