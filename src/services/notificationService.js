import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "./mysqlData";
import { db } from "./mysqlData";
import { currentUid, requireCurrentProfile, dispatchMindTrackEvent } from "./firebaseData";

function changed() { dispatchMindTrackEvent("mindtrack:notifications-changed"); }

export async function createNotification(payload) {
  const sender = await requireCurrentProfile();
  if (!payload?.ownerId) throw new Error("Notification recipient is required.");
  const ref = await addDoc(collection(db, "notifications"), {
    ownerId: String(payload.ownerId),
    title: String(payload.title || "MindTrack update"),
    message: String(payload.message || "You have a new update."),
    notificationType: String(payload.notificationType || "counselor_update"),
    senderRole: sender.role || "",
    senderId: sender.id,
    senderName: payload.hideSenderIdentity ? "" : (sender.name || ""),
    targetPath: String(payload.targetPath || "/notifications"),
    sourceType: String(payload.sourceType || ""),
    sourceId: payload.sourceId ? String(payload.sourceId) : "",
    transferRequestId: payload.transferRequestId ? String(payload.transferRequestId) : "",
    consultationId: payload.consultationId ? String(payload.consultationId) : "",
    referralStatus: payload.referralStatus ? String(payload.referralStatus) : "",
    read: false,
    cleared: false,
    createdAt: serverTimestamp(),
  });
  changed();
  return ref.id;
}

async function ownNotification(id) {
  if (!id) throw new Error("Notification ID is required.");
  const ref = doc(db, "notifications", String(id));
  const snap = await getDoc(ref);
  if (!snap.exists() || snap.data().ownerId !== currentUid()) throw new Error("Notification was not found or access was denied.");
  return ref;
}

export async function markNotificationRead(id) {
  const ref = await ownNotification(id);
  await updateDoc(ref, { read: true, readAt: serverTimestamp() });
  changed();
  return true;
}

async function bulkUpdate(patch, onlyRead = false) {
  const uid = currentUid();
  const snap = await getDocs(query(collection(db, "notifications"), where("ownerId", "==", uid)));
  const batch = writeBatch(db);
  let count = 0;
  for (const item of snap.docs) {
    const row = item.data();
    if (row.cleared === true) continue;
    if (onlyRead && row.read !== true) continue;
    batch.update(item.ref, patch);
    count += 1;
  }
  if (count) await batch.commit();
  changed();
  return count;
}

export async function markAllNotificationsRead() { return bulkUpdate({ read: true, readAt: serverTimestamp() }); }
export async function clearNotification(id) { const ref = await ownNotification(id); await updateDoc(ref, { cleared: true, clearedAt: serverTimestamp() }); changed(); return true; }
export async function clearReadNotifications() { return bulkUpdate({ cleared: true, clearedAt: serverTimestamp() }, true); }
export async function clearAllNotifications() { return bulkUpdate({ cleared: true, clearedAt: serverTimestamp() }); }
