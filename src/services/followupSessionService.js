import { collection, doc, getDoc, getDocs, orderBy, query, runTransaction, serverTimestamp, where } from "./mysqlData";
import { db } from "./mysqlData";
import { requireRole, queryDocToRow, dispatchMindTrackEvent } from "./firebaseData";

export async function bookFollowupSession(consultationId, date, time, durationMinutes = 50) {
  const counselor = await requireRole("counselor");
  if (!consultationId || !date || !time) throw new Error("Select a case, date, and time.");

  const consultationRef = doc(db, "consultations", consultationId);
  const sessionRef = doc(collection(db, "counselingSessions"));
  let sessionNumber = 2;

  await runTransaction(db, async tx => {
    const consultationSnap = await tx.get(consultationRef);
    if (!consultationSnap.exists()) throw new Error("Counseling case was not found.");
    const consultation = consultationSnap.data();
    if (counselor.role === "counselor" && consultation.assignedCounselorId !== counselor.id) {
      throw new Error("Only the currently assigned counselor can book a follow-up session.");
    }

    sessionNumber = Math.max(
      1,
      Number(consultation.lastSessionNumber || 0),
      Number(consultation.sessionNumber || 0),
    ) + 1;

    tx.set(sessionRef, {
      consultationId,
      ownerId: consultation.ownerId || "",
      counselorId: counselor.id,
      counselorName: counselor.name || "",
      sessionNumber,
      date,
      time,
      durationMinutes: Number(durationMinutes) || 50,
      status: "Scheduled",
      remarks: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.update(consultationRef, {
      lastSessionNumber: sessionNumber,
      updatedAt: serverTimestamp(),
    });
  });

  dispatchMindTrackEvent("mindtrack:counseling-changed");
  return sessionRef.id;
}

export async function listCaseSessions(consultationId) {
  const snap = await getDocs(query(
    collection(db, "counselingSessions"),
    where("consultationId", "==", consultationId),
    orderBy("createdAt", "asc"),
  ));
  return snap.docs.map(queryDocToRow);
}
