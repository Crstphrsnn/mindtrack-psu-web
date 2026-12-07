// Writes notifications within the same MySQL transaction as authorized updates.
import { randomUUID } from 'node:crypto';
import { row, saveDoc } from './db.js';
import { planStatusNotifications } from './statusNotificationPlan.js';

export async function persistStatusNotifications(conn, actor, beforeMap, afterMap, keys) {
  const updates = planStatusNotifications(actor, beforeMap, afterMap, keys);
  if (updates.length === 0) return 0;
  const sender = (await row(conn, 'profiles', actor.id))?.data || {};
  const now = new Date().toISOString();
  for (const event of updates) {
    // Notification writes share the same MySQL transaction as the source status change.
    await saveDoc(conn, 'notifications', randomUUID(), {
      ...event, senderId: actor.id, senderRole: actor.role, senderName: clean(sender.name),
      read: false, cleared: false, createdAt: now,
    });
  }
  return updates.length;
}
