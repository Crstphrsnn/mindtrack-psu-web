// Pure policies for server-generated, privacy-preserving notification email delivery.
export const EMAIL_OUTBOX_COLLECTION = 'notificationEmailOutbox';
export function newNotificationEmailJob(notificationId, recipientId, now = Date.now()) {
  return { notificationId: String(notificationId), recipientId: String(recipientId),
    state: 'pending', attempts: 0, nextAttemptAt: now, leaseUntil: 0, leaseId: '', createdAt: now };
}
export function dueEmailJob(item, now = Date.now()) {
  return Boolean(item && (item.state === 'pending' && Number(item.nextAttemptAt || 0) <= now ||
    item.state === 'sending' && Number(item.leaseUntil || 0) < now));
}
export function nextEmailRetry(attempt, now = Date.now()) {
  return now + Math.min(6 * 60 * 60_000, 30_000 * 2 ** Math.min(attempt, 10));
}
export function emailReminderContent(baseUrl = '') {
  const base = String(baseUrl || '').replace(/\/$/, '');
  const link = /^https:\/\/[^\s]+$/i.test(base) ? `${base}/notifications` : '';
  // No assessment score, nature of referral, counseling reason, names or private notes.
  return { subject: 'New MindTrack notification', text: `You have a new notification in MindTrack.\n\nSign in to view the details${link ? `:\n${link}` : '.'}\n\nDo not reply to this automated message.` };
}
