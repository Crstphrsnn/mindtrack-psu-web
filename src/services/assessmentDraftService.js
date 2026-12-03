import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from "./mysqlData";
import { db } from "./mysqlData";
import { currentUid, normalizeFirestoreData } from "./firebaseData";

export async function loadAssessmentProgress(studentId) {
  if (!studentId) return null;
  if (studentId !== currentUid()) throw new Error("Cannot load another student's assessment draft.");
  const snap = await getDoc(doc(db, "assessmentProgress", studentId));
  if (!snap.exists()) return null;
  const row = normalizeFirestoreData(snap.data());
  return { ...(row.draft || {}), updatedAt: row.clientUpdatedAt || row.draft?.updatedAt || null };
}

export async function saveAssessmentProgress(studentId, snapshot) {
  if (!studentId || studentId !== currentUid()) throw new Error("Sign in to save your assessment.");
  await setDoc(doc(db, "assessmentProgress", studentId), {
    ownerId: studentId,
    draft: {
      version: snapshot.version,
      answers: snapshot.answers,
      phq9Difficulty: snapshot.phq9Difficulty,
      notes: snapshot.notes,
      pageIndex: snapshot.pageIndex,
      updatedAt: snapshot.updatedAt,
    },
    clientUpdatedAt: snapshot.updatedAt,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export async function deleteAssessmentProgress(studentId) {
  if (!studentId) return;
  if (studentId !== currentUid()) throw new Error("Cannot clear another student's assessment draft.");
  await deleteDoc(doc(db, "assessmentProgress", studentId));
}
