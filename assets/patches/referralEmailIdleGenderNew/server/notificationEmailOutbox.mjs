// Durable email delivery via the existing MySQL documents table (no schema migration).
// Records are written inside the same transaction as in-app notifications.
// Internal collection is deliberately absent from the public docs API allowlist.
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { pool, transaction, row, saveDoc } from './db.js';
import { gmailConfigured, gmailAttempted, sendGmailEmail } from './gmailEmailDelivery.js';
import { EMAIL_OUTBOX_COLLECTION, newNotificationEmailJob, dueEmailJob, nextEmailRetry, emailReminderContent } from './notificationEmailPlan.mjs';

export async function queueNotificationEmail(conn, notificationId, recipientId) {
  if (!recipientId) return;
  await saveDoc(conn, EMAIL_OUTBOX_COLLECTION, notificationId,
    newNotificationEmailJob(notificationId, recipientId));
}
function isMailReady() { return process.env.MINDTRACK_EMAIL_NOTIFICATIONS_ENABLED !== 'false' &&
  (gmailConfigured() || !gmailAttempted() && Boolean(process.env.SMTP_HOST)); }
async function defaultDeliver(to) {
  const mail = emailReminderContent(process.env.PUBLIC_BASE_URL);
  if (gmailAttempted()) return sendGmailEmail({ to, ...mail });
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to, ...mail });
  return true;
}
function decode(data) { return typeof data === 'string' ? JSON.parse(data) : data; }
async function claim(jobId, now) {
  return transaction(async conn => {
    const previous = await row(conn, EMAIL_OUTBOX_COLLECTION, jobId, true);
    if (!previous || !dueEmailJob(previous.data, now)) return null;
    const leaseId = randomUUID();
    const next = { ...previous.data, state: 'sending', leaseId, leaseUntil: now + 120_000,
      attempts: Number(previous.data.attempts || 0) + 1 };
    await saveDoc(conn, EMAIL_OUTBOX_COLLECTION, jobId, next, previous);
    return next;
  });
}
async function settle(jobId, leaseId, delivered, now) {
  await transaction(async conn => {
    const previous = await row(conn, EMAIL_OUTBOX_COLLECTION, jobId, true);
    if (!previous || previous.data.leaseId !== leaseId || previous.data.state !== 'sending') return;
    const attempts = Number(previous.data.attempts || 0);
    const next = { ...previous.data, state: delivered ? 'sent' : 'pending',
      leaseId: '', leaseUntil: 0, nextAttemptAt: delivered ? 0 : nextEmailRetry(attempts, now),
      sentAt: delivered ? new Date(now).toISOString() : previous.data.sentAt || null };
    await saveDoc(conn, EMAIL_OUTBOX_COLLECTION, jobId, next, previous);
  });
}
export async function deliverPendingNotificationEmails({ deliver = defaultDeliver, now = Date.now() } = {}) {
  if (!isMailReady()) return { attempted: 0, skipped: 'mail-not-configured' };
  const [rows] = await pool.execute(
    `SELECT id,data FROM documents WHERE collection=? AND (
       (JSON_UNQUOTE(JSON_EXTRACT(data,'$.state'))='pending' AND
        CAST(JSON_UNQUOTE(JSON_EXTRACT(data,'$.nextAttemptAt')) AS UNSIGNED) <= ?) OR
       (JSON_UNQUOTE(JSON_EXTRACT(data,'$.state'))='sending' AND
        CAST(JSON_UNQUOTE(JSON_EXTRACT(data,'$.leaseUntil')) AS UNSIGNED) < ?))
     ORDER BY updated_at LIMIT 100`,
    [EMAIL_OUTBOX_COLLECTION, now, now]
  );
  let attempted = 0;
  for (const item of rows) {
    if (attempted >= 15) break;
    const candidate = decode(item.data);
    if (!dueEmailJob(candidate, now)) continue;
    const job = await claim(item.id, Date.now());
    if (!job) continue;
    attempted++;
    try {
      const [[account] = []] = await pool.execute(
        "SELECT email FROM accounts WHERE id=? AND disabled=0 AND approval_status='Approved' AND email_verified_at IS NOT NULL", [job.recipientId]
      );
      // Skip delivery when recipient is no longer eligible.
      if (account?.email && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(account.email)) {
        await deliver(account.email);
      }
      await settle(item.id, job.leaseId, true, Date.now());
    } catch (error) {
      // Never log recipients, mail contents, access tokens or OAuth secrets.
      console.error('MindTrack notification-email delivery failed:', error?.reason || error?.name || 'unknown');
      await settle(item.id, job.leaseId, false, Date.now());
    }
  }
  return { attempted };
}
export function startNotificationEmailWorker() {
  if (process.env.MINDTRACK_EMAIL_NOTIFICATIONS_ENABLED === 'false') return () => {};
  let running = false;
  const flush = async () => {
    if (running) return;
    running = true;
    try { await deliverPendingNotificationEmails(); }
    catch (error) { console.error('MindTrack notification email worker:', error?.code || error?.name || 'unknown'); }
    finally { running = false; }
  };
  const timer = setInterval(() => { void flush(); }, 30_000);
  timer.unref?.();
  void flush();
  return () => clearInterval(timer);
}
