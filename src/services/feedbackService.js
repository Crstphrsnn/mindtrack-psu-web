import { addDoc, collection, getDocs, orderBy, query, serverTimestamp, where } from "./mysqlData";
import { db } from "./mysqlData";
import { currentUid, requireCurrentProfile, requireRole, queryDocToRow, dispatchMindTrackEvent } from "./firebaseData";

export async function listMyMindTrackFeedback(userId) {
  const uid = currentUid();
  if (String(userId) !== uid) throw new Error("Cannot load another user's feedback history.");
  const snap = await getDocs(query(collection(db, "feedback"), where("ownerId", "==", uid), orderBy("createdAt", "desc")));
  return snap.docs.map(queryDocToRow);
}

export async function submitMindTrackFeedback({ rating, category, feedback }) {
  const stars = Number(rating);
  const cleanCategory = String(category || "Overall Experience").trim();
  const cleanMessage = String(feedback || "").trim();
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error("Choose a rating between 1 and 5 stars.");
  if (!cleanCategory || cleanCategory.length > 100) throw new Error("Select a valid feedback category.");
  if (cleanMessage.length > 1000) throw new Error("Feedback must be 1,000 characters or fewer.");
  const profile = await requireCurrentProfile();
  const ref = await addDoc(collection(db, "feedback"), {
    ownerId: profile.id,
    ownerName: profile.name || "",
    role: profile.role || "",
    department: profile.department || "",
    category: cleanCategory,
    rating: stars,
    feedback: cleanMessage,
    createdAt: serverTimestamp(),
  });
  dispatchMindTrackEvent("mindtrack:feedback-changed");
  return { id: ref.id, ownerId: profile.id, ownerName: profile.name || "", role: profile.role || "", department: profile.department || "", category: cleanCategory, rating: stars, feedback: cleanMessage, createdAt: new Date().toISOString() };
}

export async function listAdminMindTrackFeedback() {
  await requireRole("super_admin");
  const snap = await getDocs(query(collection(db, "feedback"), orderBy("createdAt", "desc")));
  return snap.docs.map(queryDocToRow);
}
