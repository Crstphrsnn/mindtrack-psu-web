import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "./mysqlData";
import { db } from "./mysqlData";
import { requireRole, queryDocToRow, normalizeFirestoreData, dispatchMindTrackEvent } from "./firebaseData";

export async function listCaseSessions(consultationId) {
  const snap = await getDocs(query(
    collection(db, "counselingSessions"),
    where("consultationId", "==", consultationId),
    orderBy("createdAt", "asc"),
  ));
  return snap.docs.map(queryDocToRow);
}

export async function getSessionPrivateNotes(sessionId) {
  await requireRole("counselor");
  const snap = await getDoc(doc(db, "sessionNotes", sessionId));
  return snap.exists() ? normalizeFirestoreData(snap.data()) : {};
}

export async function saveSessionPrivateNotes(sessionId, notes) {
  const counselor = await requireRole("counselor");
  const sessionSnap = await getDoc(doc(db, "counselingSessions", sessionId));
  if (!sessionSnap.exists()) throw new Error("Counseling session was not found.");
  const session = sessionSnap.data();
  const consultationSnap = await getDoc(doc(db, "consultations", session.consultationId));
  if (!consultationSnap.exists()) throw new Error("Counseling case was not found.");
  if (counselor.role === "counselor" && consultationSnap.data().assignedCounselorId !== counselor.id) {
    throw new Error("Only the currently assigned counselor can save private session notes.");
  }

  await setDoc(doc(db, "sessionNotes", sessionId), {
    sessionId,
    caseHistory: notes.caseHistory ?? "",
    sessionSummary: notes.sessionSummary ?? "",
    observation: notes.observation ?? "",
    recommendations: notes.recommendations ?? "",
    updatedById: counselor.id,
    updatedByName: counselor.name || "",
    updatedAt: serverTimestamp(),
  }, { merge: true });
  dispatchMindTrackEvent("mindtrack:counseling-changed");
  return true;
}

export async function saveSessionRemarks(sessionId, remarks) {
  await requireRole("counselor");
  await updateDoc(doc(db, "counselingSessions", sessionId), {
    remarks: String(remarks || ""),
    counselorRemarks: String(remarks || ""),
    updatedAt: serverTimestamp(),
  });
  dispatchMindTrackEvent("mindtrack:counseling-changed");
  return true;
}

// This is the same 12-hour label used by counselingService.slotDocumentId.
// Keep the human-readable time unchanged in the UI, but never include spaces
// in a MySQL-document ID (the server rejects them).
function displayCounselingTime(value) {
  const text = String(value || "").trim();
  const matched = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text);
  if (!matched) return text;
  const hour = Number(matched[1]);
  if (hour > 23 || Number(matched[2]) > 59) return text;
  return `${hour % 12 || 12}:${matched[2]} ${hour < 12 ? "AM" : "PM"}`;
}

function bookingSlotRef(counselorId, date, time) {
  if (!counselorId || !date || !time) throw new Error("The counseling booking is incomplete.");
  const label = displayCounselingTime(time);
  return doc(db, "counselingScheduleSlots", [counselorId, date, label.replace(/\s+/g, "")].join("__"));
}

function ensureEditableSession(actor, session, consultation) {
  if (!session?.consultationId || !consultation?.ownerId) {
    throw new Error("The counseling session or linked request is incomplete.");
  }
  if (actor.role === "counselor" && consultation.assignedCounselorId !== actor.id) {
    throw new Error("Only the currently assigned counselor can manage this session.");
  }
  if (["terminated", "concluded", "cancelled", "canceled"].includes(String(consultation.status || "").trim().toLowerCase())) {
    throw new Error("This counseling request has already been closed.");
  }
  if (String(session.status || "").trim().toLowerCase() === "terminated") {
    throw new Error("A terminated session is read-only.");
  }
  const currentNumber = Number(session.sessionNumber || 0);
  const latestNumber = Number(consultation.lastSessionNumber || consultation.sessionNumber || 0);
  if (!currentNumber || currentNumber < latestNumber) {
    throw new Error("Only the latest counseling session can be updated.");
  }
}

async function bookedSlotsForCase(consultationId) {
  return getDocs(query(collection(db, "counselingScheduleSlots"),
    where("consultationId", "==", consultationId)));
}

// Always verify the stored booking owner before releasing/changing a slot.
// It is better to request Super Admin review than to touch another case's data.
async function verifiedSlotSnapshots(tx, slots, caseId, ownerId, counselorId, actor) {
  const result = [];
  for (const slot of slots.docs) {
    const snapshot = await tx.get(slot.ref);
    if (!snapshot.exists()) continue;
    const data = snapshot.data();
    if (data.consultationId !== caseId || data.ownerId !== ownerId) {
      throw new Error("Inconsistent counseling booking data. Contact the Super Admin.");
    }
    if (actor.role === "counselor" && data.counselorId !== counselorId) {
      throw new Error("An old counselor owns this booking. Contact the Super Admin to reconcile it.");
    }
    result.push(snapshot);
  }
  return result;
}

export async function updateFollowupSession(sessionId, status, date = null, time = null) {
  const actor = await requireRole("counselor");
  const nextStatus = String(status || "").trim();
  if (!sessionId || !nextStatus) throw new Error("Choose a valid counseling session and status.");
  if (nextStatus === "Rescheduled" && (!date || !time)) {
    throw new Error("Choose a new date and time for the rescheduled session.");
  }
  const sessionRef = doc(db, "counselingSessions", sessionId);
  const initialSession = await getDoc(sessionRef);
  if (!initialSession.exists() || !initialSession.data().consultationId) {
    throw new Error("Counseling session or linked request was not found.");
  }
  const caseId = initialSession.data().consultationId;
  const consultationRef = doc(db, "consultations", caseId);
  // These are retrieved from the authorization-filtered API, then individually
  // version-checked in the commit. No private notes are read or overwritten.
  const slots = ["Terminated", "Rescheduled"].includes(nextStatus)
    ? await bookedSlotsForCase(caseId) : null;

  await runTransaction(db, async tx => {
    const [sessionSnap, consultationSnap] = await Promise.all([
      tx.get(sessionRef), tx.get(consultationRef),
    ]);
    if (!sessionSnap.exists() || !consultationSnap.exists() ||
        sessionSnap.data().consultationId !== caseId) {
      throw new Error("The counseling session or linked request changed. Refresh and retry.");
    }
    const session = sessionSnap.data();
    const consultation = consultationSnap.data();
    ensureEditableSession(actor, session, consultation);

    if (nextStatus === "Terminated") {
      const lockRef = doc(db, "counselingActiveLocks", consultation.ownerId);
      const lockSnap = await tx.get(lockRef);
      if (lockSnap.exists() && lockSnap.data().active === true &&
          lockSnap.data().consultationId !== caseId) {
        throw new Error("The student has a different active counseling request. Contact the Super Admin.");
      }
      const oldSlots = await verifiedSlotSnapshots(tx, slots, caseId,
        consultation.ownerId, consultation.assignedCounselorId, actor);
      tx.update(sessionRef, { status: "Terminated", updatedAt: serverTimestamp() });
      tx.update(consultationRef, {
        status: "Terminated",
        ...(session.date ? { date: session.date } : {}),
        ...(session.time ? { time: displayCounselingTime(session.time) } : {}),
        updatedAt: serverTimestamp(),
      });
      if (lockSnap.exists() && lockSnap.data().consultationId === caseId) {
        tx.set(lockRef, {
          ownerId: consultation.ownerId, consultationId: caseId,
          active: false, updatedAt: serverTimestamp(),
        }, { merge: true });
      }
      for (const oldSlot of oldSlots) tx.delete(oldSlot.ref);
    } else if (nextStatus === "Rescheduled") {
      const nextSlotRef = bookingSlotRef(consultation.assignedCounselorId, date, time);
      const nextSlot = await tx.get(nextSlotRef);
      if (nextSlot.exists() && nextSlot.data().consultationId !== caseId &&
          ["held", "booked"].includes(String(nextSlot.data().state || "").toLowerCase())) {
        throw new Error("The selected counseling time is already reserved.");
      }
      const oldSlots = await verifiedSlotSnapshots(tx, slots, caseId,
        consultation.ownerId, consultation.assignedCounselorId, actor);
      for (const oldSlot of oldSlots) {
        if (oldSlot.ref.id !== nextSlotRef.id) tx.delete(oldSlot.ref);
      }
      const timeLabel = displayCounselingTime(time);
      tx.set(nextSlotRef, {
        counselorId: consultation.assignedCounselorId,
        ownerId: consultation.ownerId, consultationId: caseId,
        date, time: timeLabel, state: "booked",
        createdAt: nextSlot.exists() && nextSlot.data().consultationId === caseId
          ? nextSlot.data().createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      tx.update(sessionRef, { status: "Rescheduled", date, time, updatedAt: serverTimestamp() });
      tx.update(consultationRef, {
        status: "Rescheduled", date, time: timeLabel, updatedAt: serverTimestamp(),
      });
    } else {
      tx.update(sessionRef, {
        status: nextStatus,
        ...(date ? { date } : {}),
        ...(time ? { time } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  });
  dispatchMindTrackEvent("mindtrack:counseling-changed");
  return true;
}

export async function bookFollowupFromSession(sessionId, date, time) {
  const actor = await requireRole("counselor");
  if (!sessionId || !date || !time) throw new Error("Choose a session, date, and time.");
  const currentRef = doc(db, "counselingSessions", sessionId);
  const currentSnap = await getDoc(currentRef);
  if (!currentSnap.exists() || !currentSnap.data().consultationId) {
    throw new Error("Counseling session or linked request was not found.");
  }
  const caseId = currentSnap.data().consultationId;
  const consultationRef = doc(db, "consultations", caseId);
  const nextSessionRef = doc(collection(db, "counselingSessions"));
  const existingSlots = await bookedSlotsForCase(caseId);

  await runTransaction(db, async tx => {
    const [currentSessionSnap, consultationSnap] = await Promise.all([
      tx.get(currentRef), tx.get(consultationRef),
    ]);
    if (!currentSessionSnap.exists() || !consultationSnap.exists() ||
        currentSessionSnap.data().consultationId !== caseId) {
      throw new Error("Counseling session or request changed. Refresh and retry.");
    }
    const current = currentSessionSnap.data();
    const consultation = consultationSnap.data();
    ensureEditableSession(actor, current, consultation);

    const lockSnap = await tx.get(doc(db, "counselingActiveLocks", consultation.ownerId));
    if (!lockSnap.exists() || lockSnap.data().active !== true ||
        lockSnap.data().consultationId !== caseId) {
      throw new Error("The active counseling request lock is missing or inconsistent. Contact the Super Admin.");
    }
    const nextSlotRef = bookingSlotRef(consultation.assignedCounselorId, date, time);
    const nextSlot = await tx.get(nextSlotRef);
    if (nextSlot.exists() && nextSlot.data().consultationId !== caseId &&
        ["held", "booked"].includes(String(nextSlot.data().state || "").toLowerCase())) {
      throw new Error("The selected counseling time is already reserved.");
    }
    const oldSlots = await verifiedSlotSnapshots(tx, existingSlots, caseId,
      consultation.ownerId, consultation.assignedCounselorId, actor);
    for (const oldSlot of oldSlots) {
      if (oldSlot.ref.id !== nextSlotRef.id) tx.delete(oldSlot.ref);
    }
    const timeLabel = displayCounselingTime(time);
    tx.set(nextSlotRef, {
      counselorId: consultation.assignedCounselorId,
      ownerId: consultation.ownerId, consultationId: caseId,
      date, time: timeLabel, state: "booked",
      createdAt: nextSlot.exists() && nextSlot.data().consultationId === caseId
        ? nextSlot.data().createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });

    const sessionNumber = Math.max(1,
      Number(consultation.lastSessionNumber || 0),
      Number(consultation.sessionNumber || 0),
      Number(current.sessionNumber || 0)) + 1;
    tx.update(currentRef, { status: "Follow-up Counseling", updatedAt: serverTimestamp() });
    tx.set(nextSessionRef, {
      consultationId: caseId,
      ownerId: current.ownerId || consultation.ownerId,
      counselorId: consultation.assignedCounselorId,
      counselorName: consultation.assignedCounselorName || actor.name || "",
      parentSessionId: sessionId,
      sessionNumber, date, time,
      durationMinutes: current.durationMinutes || 50,
      status: "Scheduled", remarks: "",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    // Counselor Schedule explicitly recognizes this base status. Follow-up
    // details remain visible through the separate session history.
    tx.update(consultationRef, {
      lastSessionNumber: sessionNumber,
      status: "Scheduled for counseling",
      date, time: timeLabel,
      updatedAt: serverTimestamp(),
    });
  });

  dispatchMindTrackEvent("mindtrack:counseling-changed");
  return nextSessionRef.id;
}
