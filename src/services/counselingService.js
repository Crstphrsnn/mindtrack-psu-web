import {
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
} from "./mysqlData";
import { db } from "./mysqlData";
import {
  currentUid,
  requireCurrentProfile,
  requireRole,
  normalizeFirestoreData,
  dispatchMindTrackEvent,
} from "./firebaseData";
import { createNotification } from "./notificationService";
import {
  counselingUrgencyForConcern,
  counselingUrgencyRank,
  isRoleConflictRelevantConcern,
} from "../config/counselingUrgency";

const TERMINAL_STATUSES = new Set(["Terminated", "Cancelled", "Concluded", "Canceled"]);
const BOOKED_STATUSES = new Set(["Scheduled for counseling", "Schedule for counseling", "Rescheduled"]);
const SESSION_STATUSES = new Set(["Scheduled for counseling", "Schedule for counseling", "Rescheduled", "Terminated", "Concluded"]);

function changed() {
  dispatchMindTrackEvent("mindtrack:counseling-changed");
}

function slotDocumentId(counselorId, date, time) {
  const safeTime = String(time || "").trim().replace(/\s+/g, "");
  return [counselorId, date, safeTime]
    .map(value => String(value || "").trim())
    .join("__");
}

function slotRef(counselorId, date, time) {
  if (!counselorId || !date || !time) return null;
  return doc(db, "counselingScheduleSlots", slotDocumentId(counselorId, date, time));
}

function activeLockRef(ownerId) {
  return doc(db, "counselingActiveLocks", ownerId);
}

function slotPayload({ counselorId, ownerId, consultationId, date, time, state }) {
  return {
    counselorId,
    ownerId,
    consultationId,
    date,
    time,
    state,
    updatedAt: serverTimestamp(),
  };
}

function ensureBookedSlotAvailable(snapshot, consultationId = "") {
  if (!snapshot?.exists()) return;
  const row = snapshot.data();
  const booked = String(row.state || "").trim().toLowerCase() === "booked";
  if (booked && row.consultationId !== consultationId) {
    throw new Error("That counseling time is already confirmed for another session. Choose another schedule.");
  }
}

async function resolvePreferredCounselor(profile, form = {}) {
  const preferredCounselorId = String(
    form.preferredCounselorId || profile.assignedCounselorId || ""
  ).trim();
  if (!preferredCounselorId) {
    throw new Error("Choose a preferred counselor or contact the Guidance Office for counselor assignment.");
  }

  const counselorSnap = await getDoc(doc(db, "counselorDirectory", preferredCounselorId));
  if (!counselorSnap.exists() || counselorSnap.data()?.active !== true) {
    throw new Error("The selected preferred counselor is not currently available. Choose another counselor.");
  }

  const counselor = counselorSnap.data();
  const category = String(form.category || "").trim();
  const roleConflictRelevant = isRoleConflictRelevantConcern(category);
  const hasRoleConflictAnswer = Object.prototype.hasOwnProperty.call(form, "roleConflict");
  const normalizedConflictAnswer = String(form.roleConflict ?? "").trim().toLowerCase();
  const validRoleConflictAnswer = typeof form.roleConflict === "boolean" || ["yes", "no"].includes(normalizedConflictAnswer);
  const roleConflictDeclared = form.roleConflict === true || normalizedConflictAnswer === "yes";
  if (roleConflictRelevant && (!hasRoleConflictAnswer || !validRoleConflictAnswer)) {
    throw new Error("Answer the counselor role-conflict question before submitting this academic or teacher-related concern.");
  }
  if (roleConflictRelevant && roleConflictDeclared) {
    throw new Error("Choose another counselor because the selected counselor is directly involved in this academic or teacher-related concern.");
  }

  return {
    id: preferredCounselorId,
    name: String(counselor.name || ""),
    department: String(counselor.department || ""),
  };
}

async function notifyCounselorOfRequest(counselorId, consultationId, urgencyLevel) {
  try {
    await createNotification({
      ownerId: counselorId,
      title: urgencyLevel === "Urgent" ? "Urgent counseling request" : "New counseling request",
      message: urgencyLevel === "Urgent"
        ? "You have an urgent counseling request. Open Counseling Requests to review it."
        : "You have a new counseling request. Open Counseling Requests to review it.",
      notificationType: urgencyLevel === "Urgent" ? "urgent_counseling_request" : "counseling_request",
      sourceType: "consultation",
      sourceId: consultationId,
      consultationId,
      targetPath: "/counseling-requests",
      hideSenderIdentity: true,
    });
  } catch (error) {
    // The request is already saved. Notification failure must not falsely report submission failure.
    console.error("MindTrack counselor notification failed", error);
  }
}

export async function submitCounselingRequest(form) {
  const profile = await requireCurrentProfile();
  if (profile.role !== "student") throw new Error("Only student accounts can submit counseling requests.");

  const date = form.date || null;
  const time = String(form.time || "");
  if (!date || !time) throw new Error("Choose a counseling date and time.");

  const counselor = await resolvePreferredCounselor(profile, form);
  const category = String(form.category || "").trim();
  const urgencyLevel = counselingUrgencyForConcern(category);
  const urgencyRank = counselingUrgencyRank(urgencyLevel);

  const consultationRef = doc(collection(db, "consultations"));
  const lockRef = activeLockRef(profile.id);

  await runTransaction(db, async tx => {
    const lockSnap = await tx.get(lockRef);
    if (lockSnap.exists() && lockSnap.data().active === true) {
      throw new Error("You already have an active counseling request. Wait for it to be terminated before submitting another.");
    }

    tx.set(consultationRef, {
      ownerId: profile.id,
      ownerName: profile.name || "",
      role: profile.role,
      department: profile.department || "",
      program: profile.program || "",
      preferredCounselorId: counselor.id,
      preferredCounselorName: counselor.name,
      preferredCounselorDepartment: counselor.department,
      assignedCounselorId: counselor.id,
      assignedCounselorName: counselor.name,
      assignedCounselorDepartment: counselor.department,
      mode: String(form.mode || ""),
      date,
      time,
      category,
      concern: category,
      urgencyLevel,
      urgencyRank,
      roleConflictChecked: isRoleConflictRelevantConcern(category),
      roleConflictDeclared: false,
      message: String(form.message || ""),
      status: "Pending approval",
      counselorRemarks: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // A student's selected date/time is a preference only. Multiple pending requests
    // may share a preferred slot. The slot becomes exclusive only after a counselor
    // confirms it as Scheduled/Rescheduled.
    tx.set(lockRef, {
      ownerId: profile.id,
      consultationId: consultationRef.id,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  changed();
  await notifyCounselorOfRequest(counselor.id, consultationRef.id, urgencyLevel);
  return consultationRef.id;
}

export async function editCounselingRequest(id, form) {
  if (!id) throw new Error("Counseling request ID is missing.");
  const uid = currentUid();
  const profile = await requireCurrentProfile();
  const counselor = await resolvePreferredCounselor(profile, form);
  const consultationRef = doc(db, "consultations", id);
  const category = String(form.category || "").trim();
  const urgencyLevel = counselingUrgencyForConcern(category);

  await runTransaction(db, async tx => {
    const snap = await tx.get(consultationRef);
    if (!snap.exists()) throw new Error("Counseling request was not found.");
    const row = snap.data();
    if (row.ownerId !== uid) throw new Error("You can edit only your own counseling request.");
    if (!["Pending approval", "Pending", "Requested"].includes(row.status || "Pending approval")) {
      throw new Error("This request can no longer be edited.");
    }

    const nextDate = form.date || null;
    const nextTime = String(form.time || "");
    if (!nextDate || !nextTime) throw new Error("Choose a counseling date and time.");

    // Remove any legacy held slot created by older versions. Pending preferences no longer reserve slots.
    const oldSlotRef = slotRef(row.assignedCounselorId, row.date, row.time);
    if (oldSlotRef) {
      const oldSlotSnap = await tx.get(oldSlotRef);
      if (
        oldSlotSnap?.exists() &&
        oldSlotSnap.data().consultationId === id &&
        String(oldSlotSnap.data().state || "").toLowerCase() !== "booked"
      ) {
        tx.delete(oldSlotRef);
      }
    }

    tx.update(consultationRef, {
      preferredCounselorId: counselor.id,
      preferredCounselorName: counselor.name,
      preferredCounselorDepartment: counselor.department,
      assignedCounselorId: counselor.id,
      assignedCounselorName: counselor.name,
      assignedCounselorDepartment: counselor.department,
      mode: String(form.mode || ""),
      date: nextDate,
      time: nextTime,
      category,
      concern: category,
      urgencyLevel,
      urgencyRank: counselingUrgencyRank(urgencyLevel),
      roleConflictChecked: isRoleConflictRelevantConcern(category),
      roleConflictDeclared: false,
      message: String(form.message || ""),
      updatedAt: serverTimestamp(),
    });
  });

  changed();
  return true;
}

export async function updateCounselingRequest(id, status, remarks = "", schedule = {}) {
  const reviewer = await requireRole("counselor");
  if (!id) throw new Error("Counseling request ID is missing.");
  const consultationRef = doc(db, "consultations", id);
  const nextStatus = String(status || "");
  let sessionNumber = 0;

  await runTransaction(db, async tx => {
    const snap = await tx.get(consultationRef);
    if (!snap.exists()) throw new Error("Counseling request was not found.");
    const row = snap.data();
    if (reviewer.role === "counselor" && row.assignedCounselorId !== reviewer.id) {
      throw new Error("Only the currently assigned counselor can update this counseling request.");
    }

    const nextDate = schedule.date || row.date || null;
    const nextTime = schedule.time || row.time || "";
    const isTerminal = TERMINAL_STATUSES.has(nextStatus);
    const shouldBookSlot = BOOKED_STATUSES.has(nextStatus);
    const oldSlotRef = slotRef(row.assignedCounselorId, row.date, row.time);
    const nextSlotRef = slotRef(row.assignedCounselorId, nextDate, nextTime);
    const movingSlot = oldSlotRef?.path !== nextSlotRef?.path;

    let oldSlotSnap = null;
    let nextSlotSnap = null;
    if (oldSlotRef) oldSlotSnap = await tx.get(oldSlotRef);
    if (shouldBookSlot && nextSlotRef && (movingSlot || !oldSlotSnap?.exists())) {
      nextSlotSnap = await tx.get(nextSlotRef);
      ensureBookedSlotAvailable(nextSlotSnap, id);
    }
    if (shouldBookSlot && nextSlotRef && !movingSlot && oldSlotSnap?.exists()) {
      ensureBookedSlotAvailable(oldSlotSnap, id);
    }

    const existingSessionNumber = Number(row.sessionNumber || 0);
    if (existingSessionNumber > 0) sessionNumber = existingSessionNumber;
    else if (SESSION_STATUSES.has(nextStatus)) sessionNumber = 1;

    tx.update(consultationRef, {
      status: nextStatus,
      counselorRemarks: String(remarks || ""),
      ...(schedule.date ? { date: nextDate } : {}),
      ...(schedule.time ? { time: nextTime } : {}),
      ...(sessionNumber ? {
        sessionNumber,
        lastSessionNumber: Math.max(Number(row.lastSessionNumber || 0), sessionNumber),
      } : {}),
      updatedAt: serverTimestamp(),
    });

    if (isTerminal) {
      if (oldSlotSnap?.exists() && oldSlotSnap.data().consultationId === id) tx.delete(oldSlotRef);
      tx.set(activeLockRef(row.ownerId), {
        ownerId: row.ownerId,
        consultationId: id,
        active: false,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      return;
    }

    if (!shouldBookSlot) {
      if (oldSlotSnap?.exists() && oldSlotSnap.data().consultationId === id) tx.delete(oldSlotRef);
      return;
    }

    if (movingSlot && oldSlotSnap?.exists() && oldSlotSnap.data().consultationId === id) tx.delete(oldSlotRef);
    if (nextSlotRef) {
      tx.set(nextSlotRef, {
        ...slotPayload({
          counselorId: row.assignedCounselorId,
          ownerId: row.ownerId,
          consultationId: id,
          date: nextDate,
          time: nextTime,
          state: "booked",
        }),
        createdAt: (nextSlotSnap?.exists() ? nextSlotSnap.data().createdAt : oldSlotSnap?.data()?.createdAt) || serverTimestamp(),
      }, { merge: true });
    }
  });

  changed();
  return sessionNumber;
}

export async function getCounselingNotes(id) {
  await requireRole("counselor");
  const snap = await getDoc(doc(db, "counselingNotes", id));
  return snap.exists() ? normalizeFirestoreData(snap.data()) : {};
}

export async function saveCounselingNotes(id, notes) {
  const profile = await requireRole("counselor");
  const consultationSnap = await getDoc(doc(db, "consultations", id));
  if (!consultationSnap.exists()) throw new Error("Counseling request was not found.");
  const consultation = consultationSnap.data();
  if (profile.role === "counselor" && consultation.assignedCounselorId !== profile.id) {
    throw new Error("Only the currently assigned counselor can save private counseling notes.");
  }
  await setDoc(doc(db, "counselingNotes", id), {
    consultationId: id,
    ownerId: consultation.ownerId || "",
    caseHistory: String(notes.caseHistory || ""),
    counselingSessionSummary: String(notes.counselingSessionSummary || ""),
    counselorObservation: String(notes.counselorObservation || ""),
    recommendedActions: String(notes.recommendedActions || ""),
    recommendations: String(notes.recommendedActions || notes.recommendations || ""),
    updatedById: profile.id,
    updatedByName: profile.name || "",
    updatedAt: serverTimestamp(),
  }, { merge: true });
  changed();
  return true;
}
