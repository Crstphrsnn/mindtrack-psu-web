import { collection, doc, runTransaction, serverTimestamp } from "./mysqlData";
import { db } from "./mysqlData";
import { currentUid, requireCurrentProfile, dispatchMindTrackEvent } from "./firebaseData";

export async function submitAssessment(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Assessment data is missing or invalid.");
  }
  const uid = currentUid();
  const profile = await requireCurrentProfile();
  if (profile.role !== "student") throw new Error("Only student accounts can submit psychological assessments.");
  if (payload.ownerId && payload.ownerId !== uid) throw new Error("Assessment ownership does not match the signed-in account.");

  const assessmentRef = doc(collection(db, "assessments"));
  const lockRef = doc(db, "assessmentLocks", uid);
  const progressRef = doc(db, "assessmentProgress", uid);

  await runTransaction(db, async tx => {
    const lockSnap = await tx.get(lockRef);
    const lock = lockSnap.exists() ? lockSnap.data() : null;
    if (!lock) throw new Error("Assessment eligibility has not been initialized. Contact the Super Admin.");
    if (!["Eligible", "Concluded", "Completed"].includes(lock.status)) {
      throw new Error("You already have an active psychological assessment.");
    }
    tx.set(assessmentRef, {
      ...payload,
      ownerId: uid,
      ownerName: profile.name || payload.ownerName || "",
      role: profile.role,
      department: profile.department || payload.department || "",
      program: profile.program || payload.program || "",
      assignedCounselorId: profile.assignedCounselorId || "",
      assignedCounselorName: profile.assignedCounselorName || "",
      reviewed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.set(lockRef, {
      ownerId: uid,
      latestAssessmentId: assessmentRef.id,
      status: "Active",
      earlyReassessmentAllowed: false,
      createdAt: lock?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });
    tx.delete(progressRef);
  });

  dispatchMindTrackEvent("mindtrack:assessments-changed");
  return assessmentRef.id;
}
