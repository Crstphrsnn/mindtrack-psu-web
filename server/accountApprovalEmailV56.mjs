import { newNotificationEmailJob, dueEmailJob, nextEmailRetry } from './notificationEmailPlan.mjs';
import { randomUUID } from 'node:crypto';

// Server-only collection. Approval notices are transactional, not optional reminders.
export const APPROVAL_OUTBOX = 'accountApprovalEmailOutbox';
const eligibleRoles = new Set(['student','teaching','non_teaching','counselor']);
const validInstitution = email => /^[^\s@<>]+@psu\.edu\.ph$/i.test(String(email || ''));
export function approvalEmailContent(baseUrl) {
  return {subject:'Your MindTrack Account Has Been Approved',text:`Dear MindTrack user,\n\nYour MindTrack account has been approved by the Super Admin. You can now log in using your registered PSU institutional email and password.\n\nLog in: ${baseUrl}/login\n\nIf you need assistance, please contact the PSU Lingayen Guidance Office.\n\nRegards,\nMindTrack\nPSU Lingayen Guidance Office\n\nThis is an automated notification. Please do not reply.`};
}
export async function queueApprovalEmail(conn, account, {row,saveDoc}, now=Date.now()) {
  if (!eligibleRoles.has(account.role) || !account.email_verified_at || account.disabled || !validInstitution(account.email)) return 'not-eligible';
  // Account approval holds the account row lock; one job per account, never reset a sent job.
  const existing = await row(conn,APPROVAL_OUTBOX,account.id,true);
  if (existing) return 'already-queued';
  await saveDoc(conn,APPROVAL_OUTBOX,account.id,{...newNotificationEmailJob(account.id,account.id,now),email:account.email},null);
  return 'queued';
}

// Inject dependencies so the same worker logic can be exercised with a transactional test DB.
export async function processApprovalEmail(jobId, { transaction, row, saveDoc, deliver, readAccount, baseUrl, clock = Date.now, logFailure = () => {} }) {
  const job = await transaction(async conn => {
    const prev = await row(conn, APPROVAL_OUTBOX, jobId, true);
    const now = clock();
    if (!prev || !dueEmailJob(prev.data, now)) return null;
    const next = { ...prev.data, state:'sending', leaseId:randomUUID(), leaseUntil:now+180_000, attempts:Number(prev.data.attempts||0)+1 };
    await saveDoc(conn, APPROVAL_OUTBOX, jobId, next, prev);
    return next;
  });
  if (!job) return 'not-due';
  let state = 'sent';
  try {
    const account = await readAccount(job.recipientId);
    if (!account || account.approval_status !== 'Approved' || account.disabled || !account.email_verified_at || !eligibleRoles.has(account.role) || account.email !== job.email || !validInstitution(job.email)) state = 'cancelled';
    else await deliver({to:job.email,...approvalEmailContent(baseUrl())});
  } catch (error) {
    state = 'pending';
    logFailure(error);
  }
  await transaction(async conn => {
    const prev = await row(conn, APPROVAL_OUTBOX, jobId, true);
    if (!prev || prev.data.state !== 'sending' || prev.data.leaseId !== job.leaseId) return;
    const now = clock();
    const next = {...prev.data,state,leaseId:'',leaseUntil:0,nextAttemptAt:state==='pending'?nextEmailRetry(job.attempts,now):0,
      sentAt:state==='sent'?new Date(now).toISOString():null};
    // Remove the duplicated email address once no further delivery is needed.
    if (state !== 'pending') delete next.email;
    await saveDoc(conn, APPROVAL_OUTBOX, jobId, next, prev);
  });
  return state;
}
