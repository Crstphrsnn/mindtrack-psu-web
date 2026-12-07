import { collection, doc, getDoc, getDocs, query, where, writeBatch } from "./mysqlData";
import { db } from "./mysqlData";
import { requireRole, dispatchMindTrackEvent } from "./firebaseData";

export async function deleteUnprocessedCounselingRequest(consultationId, reason) {
  await requireRole("super_admin");
  if (!consultationId) throw new Error("Counseling request ID is missing.");
  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 10 || cleanReason.length > 500) {
    throw new Error("Provide a cleanup reason between 10 and 500 characters.");
  }

  const consultationRef = doc(db, "consultations", consultationId);
  const consultationSnap = await getDoc(consultationRef);
  if (!consultationSnap.exists()) throw new Error("Counseling request was not found.");
  const consultation = consultationSnap.data();

  const [sessions, slots] = await Promise.all([
    getDocs(query(collection(db, "counselingSessions"), where("consultationId", "==", consultationId))),
    getDocs(query(collection(db, "counselingScheduleSlots"), where("consultationId", "==", consultationId))),
  ]);
  if (!sessions.empty) throw new Error("This request already has counseling sessions and cannot be removed with cleanup.");

  const batch = writeBatch(db);
  slots.docs.forEach(item => batch.delete(item.ref));
  batch.delete(doc(db, "counselingNotes", consultationId));
  batch.delete(consultationRef);

  if (consultation.ownerId) {
    const lockRef = doc(db, "counselingActiveLocks", consultation.ownerId);
    const lockSnap = await getDoc(lockRef);
    if (lockSnap.exists() && lockSnap.data().consultationId === consultationId) batch.delete(lockRef);
  }

  await batch.commit();
  dispatchMindTrackEvent("mindtrack:counseling-changed");
  dispatchMindTrackEvent("mindtrack:notifications-changed");
  return true;
}
