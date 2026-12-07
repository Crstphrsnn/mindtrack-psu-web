import { collection, doc, getDocs, query, where, writeBatch } from "./mysqlData";
import { db } from "./mysqlData";
import { requireRole, dispatchMindTrackEvent } from "./firebaseData";

const BATCH_LIMIT = 50;

async function commitDeletes(refs) {
  for (let offset = 0; offset < refs.length; offset += BATCH_LIMIT) {
    const batch = writeBatch(db);
    refs.slice(offset, offset + BATCH_LIMIT).forEach(ref => batch.delete(ref));
    await batch.commit();
  }
}

export async function deleteTestStudentAccount(studentId, reason, confirmation, role = "student") {
  await requireRole("super_admin");
  if (!String(studentId || "").trim()) throw new Error("Invalid account ID.");
  if (role !== "student") throw new Error("This cleanup action is limited to student test accounts.");
  if (confirmation !== "DELETE ACCOUNT") throw new Error("Type DELETE ACCOUNT to confirm.");
  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 10 || cleanReason.length > 500) throw new Error("Provide a reason between 10 and 500 characters.");

  const refs = [];
  const ownedCollections = ["assessments", "referrals", "feedback", "notifications", "transferRequests", "counselingScheduleSlots"];
  for (const name of ownedCollections) {
    const snap = await getDocs(query(collection(db, name), where("ownerId", "==", studentId)));
    for (const item of snap.docs) {
      refs.push(item.ref);
      if (name === "referrals") refs.push(doc(db, "referralNotes", item.id));
    }
  }

  const consultationSnap = await getDocs(query(collection(db, "consultations"), where("ownerId", "==", studentId)));
  for (const consultation of consultationSnap.docs) {
    const sessionSnap = await getDocs(query(collection(db, "counselingSessions"), where("consultationId", "==", consultation.id)));
    for (const session of sessionSnap.docs) {
      refs.push(doc(db, "sessionNotes", session.id));
      refs.push(session.ref);
    }
    refs.push(doc(db, "counselingNotes", consultation.id));
    refs.push(consultation.ref);
  }

  for (const name of ["privateProfiles", "assessmentLocks", "assessmentProgress", "studentVacantSlots", "registrationPrivacyConsents", "counselingActiveLocks"]) {
    refs.push(doc(db, name, studentId));
  }
  refs.push(doc(db, "profiles", studentId));

  await commitDeletes(refs);

  // MySQL account and sessions are deleted by the server when profiles/{studentId} is deleted.
  dispatchMindTrackEvent("mindtrack:profiles-changed");
  dispatchMindTrackEvent("mindtrack:counseling-changed");
  dispatchMindTrackEvent("mindtrack:notifications-changed");
  return true;
}
