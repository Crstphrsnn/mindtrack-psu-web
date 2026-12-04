import { collection, doc, runTransaction, serverTimestamp } from "./mysqlData";
import { db } from "./mysqlData";
import { currentUid, requireCurrentProfile, dispatchMindTrackEvent } from "./firebaseData";

const ASSESSMENT_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

function toMillis(value) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

function nextEligibleMillis(lock) {
  const explicit = toMillis(lock?.nextEligibleAt);
  if (explicit) return explicit;
  const concluded = toMillis(lock?.concludedAt || lock?.updatedAt);
  return concluded ? concluded + ASSESSMENT_COOLDOWN_MS : 0;
}

function cooldownStillActive(lock) {
  if (!lock || lock.earlyReassessmentAllowed === true || lock.status === "Eligible") return false;
  if (!["Cooldown", "Concluded", "Completed"].includes(String(lock.status || ""))) return false;
  const eligibleAt = nextEligibleMillis(lock);
  return !eligibleAt || Date.now() < eligibleAt;
}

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
    if (cooldownStillActive(lock)) {
      const eligibleAt = nextEligibleMillis(lock);
      const formatted = eligibleAt
        ? new Date(eligibleAt).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" })
        : "after the 14-day cooldown";
      throw new Error(`A new psychological assessment is available ${formatted}. MindTrack applies a 14-day cooldown after a completed assessment.`);
    }
    if (!["Eligible", "Concluded", "Completed", "Cooldown"].includes(lock.status)) {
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
      nextEligibleAt: null,
      createdAt: lock?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });
    tx.delete(progressRef);
  });

  dispatchMindTrackEvent("mindtrack:assessments-changed");
  return assessmentRef.id;
}
