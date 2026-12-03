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

const TERMINAL_STATUSES = new Set(["Terminated", "Cancelled", "Concluded", "Canceled"]);
const BOOKED_STATUSES = new Set(["Scheduled for counseling", "Schedule for counseling", "Rescheduled"]);
const SESSION_STATUSES = new Set(["Scheduled for counseling", "Schedule for counseling", "Rescheduled", "Terminated", "Concluded"]);

function changed() {
  dispatchMindTrackEvent("mindtrack:counseling-changed");
}


function slotDocumentId(counselorId, date, time) {
  const safeTime = String(time || "")
    .trim()
    .replace(/\s+/g, "");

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

function ensureSlotAvailable(snapshot, consultationId = "") {
  if (!snapshot?.exists()) return;
  const row = snapshot.data();
  const active = ["held", "booked"].includes(String(row.state || "").trim().toLowerCase());
  if (active && row.consultationId !== consultationId) {
    throw new Error("That counseling time is already reserved. Choose another.");
  }
}

export async function submitCounselingRequest(form) {
  const profile = await requireCurrentProfile();
  if (profile.role !== "student") throw new Error("Only student accounts can submit counseling requests.");
  if (!profile.assignedCounselorId) throw new Error("Your counselor assignment is not ready. Contact the Guidance Office.");

  const date = form.date || null;
  const time = String(form.time || "");
  if (!date || !time) throw new Error("Choose a counseling date and time.");

  const consultationRef = doc(collection(db, "consultations"));
  const lockRef = activeLockRef(profile.id);
  const scheduleRef = slotRef(profile.assignedCounselorId, date, time);

  await runTransaction(db, async tx => {
    const [lockSnap, scheduleSnap] = await Promise.all([
      tx.get(lockRef),
      tx.get(scheduleRef),
    ]);
    if (lockSnap.exists() && lockSnap.data().active === true) {
      throw new Error("You already have an active counseling request. Wait for it to be terminated before submitting another.");
    }
    ensureSlotAvailable(scheduleSnap);

    tx.set(consultationRef, {
      ownerId: profile.id,
      ownerName: profile.name || "",
      role: profile.role,
      department: profile.department || "",
      program: profile.program || "",
      assignedCounselorId: profile.assignedCounselorId || "",
      assignedCounselorName: profile.assignedCounselorName || "",
      assignedCounselorDepartment: profile.assignedCounselorDepartment || "",
      mode: String(form.mode || ""),
      date,
      time,
      category: String(form.category || ""),
      concern: String(form.category || ""),
      message: String(form.message || ""),
      status: "Pending approval",
      counselorRemarks: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.set(scheduleRef, {
      ...slotPayload({
        counselorId: profile.assignedCounselorId,
        ownerId: profile.id,
        consultationId: consultationRef.id,
        date,
        time,
        state: "held",
      }),
      createdAt: serverTimestamp(),
    });
    tx.set(lockRef, {
      ownerId: profile.id,
      consultationId: consultationRef.id,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  changed();
  return consultationRef.id;
}

export async function editCounselingRequest(id, form) {
  if (!id) throw new Error("Counseling request ID is missing.");
  const uid = currentUid();
  const consultationRef = doc(db, "consultations", id);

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

    const oldSlotRef = slotRef(row.assignedCounselorId, row.date, row.time);
    const newSlotRef = slotRef(row.assignedCounselorId, nextDate, nextTime);
    const movingSlot = oldSlotRef?.path !== newSlotRef?.path;
    let oldSlotSnap = null;
    let newSlotSnap = null;

    if (movingSlot && oldSlotRef) oldSlotSnap = await tx.get(oldSlotRef);
    if (movingSlot && newSlotRef) newSlotSnap = await tx.get(newSlotRef);
    if (movingSlot) ensureSlotAvailable(newSlotSnap, id);

    tx.update(consultationRef, {
      mode: String(form.mode || ""),
      date: nextDate,
      time: nextTime,
      category: String(form.category || ""),
      concern: String(form.category || ""),
      message: String(form.message || ""),
      updatedAt: serverTimestamp(),
    });

    if (movingSlot) {
      if (oldSlotSnap?.exists() && oldSlotSnap.data().consultationId === id) tx.delete(oldSlotRef);
      tx.set(newSlotRef, {
        ...slotPayload({
          counselorId: row.assignedCounselorId,
          ownerId: uid,
          consultationId: id,
          date: nextDate,
          time: nextTime,
          state: "held",
        }),
        createdAt: serverTimestamp(),
      });
    }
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
    const nextState = BOOKED_STATUSES.has(nextStatus) ? "booked" : "held";
    const oldSlotRef = slotRef(row.assignedCounselorId, row.date, row.time);
    const nextSlotRef = slotRef(row.assignedCounselorId, nextDate, nextTime);
    const movingSlot = oldSlotRef?.path !== nextSlotRef?.path;

    let oldSlotSnap = null;
    let nextSlotSnap = null;
    if (oldSlotRef) oldSlotSnap = await tx.get(oldSlotRef);
    if (!isTerminal && nextSlotRef && (movingSlot || !oldSlotSnap?.exists())) {
      nextSlotSnap = await tx.get(nextSlotRef);
      ensureSlotAvailable(nextSlotSnap, id);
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

    if (movingSlot && oldSlotSnap?.exists() && oldSlotSnap.data().consultationId === id) tx.delete(oldSlotRef);
    if (nextSlotRef) {
      tx.set(nextSlotRef, {
        ...slotPayload({
          counselorId: row.assignedCounselorId,
          ownerId: row.ownerId,
          consultationId: id,
          date: nextDate,
          time: nextTime,
          state: nextState,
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
