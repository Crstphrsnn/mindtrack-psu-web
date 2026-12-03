// Writes notifications within the same MySQL transaction as authorized updates.
import { randomUUID } from 'node:crypto';
import { planStatusNotifications } from './statusNotificationPlan.js';

// Hotfix: previous patch referenced clean() without defining it.
const clean = (value) => String(value ?? '').trim().slice(0,100);

export async function persistStatusNotifications(conn, actor, beforeMap, afterMap, keys, dependencies) {
  const updates = planStatusNotifications(actor, beforeMap, afterMap, keys);
  if (updates.length === 0) return 0;
  // Inject the existing persistence primitives in tests; production still uses MySQL.
  const { row, saveDoc, queueNotificationEmail } = dependencies || {
    ...await import('./db.js'), ...await import('./notificationEmailOutbox.mjs'),
  };
  const sender = (await row(conn, 'profiles', actor.id))?.data || {};
  const now = new Date().toISOString();
  let count = 0;
  for (const event of updates) {
    if (event.sourceType === 'walkin') {
      // Existing authorization already guards edits and immutable studentId.
      // Confirm the linked recipient still has a valid student account and assignment.
      const [[account] = []] = await conn.execute(
        "SELECT id FROM accounts WHERE id=? AND role='student' AND approval_status='Approved' AND disabled=0 AND email_verified_at IS NOT NULL",
        [event.ownerId]
      );
      if (account?.id !== event.ownerId) continue;
      const profile = (await row(conn, 'profiles', event.ownerId))?.data;
      if (profile?.role !== 'student' || profile.assignedCounselorId !== actor.id) continue;
    }
    // Notification writes share the same MySQL transaction as the source status change.
    const notificationId = randomUUID();
    await saveDoc(conn, 'notifications', notificationId, {
      ...event, senderId: actor.id, senderRole: actor.role, senderName: clean(sender.name),
      read: false, cleared: false, createdAt: now,
    });
    await queueNotificationEmail(conn, notificationId, event.ownerId);
    count++;
  }
  return count;
}
