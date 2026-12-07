import { newNotificationEmailJob, dueEmailJob, nextEmailRetry } from './notificationEmailPlan.mjs';
import { randomUUID } from 'node:crypto';

// Server-only collection; deliberately not in the generic document API allowlist.
export const REJECTION_OUTBOX = 'accountRejectionEmailOutbox';
export const REJECTION_REASON = 'Registration rejected by Super Admin; a new registration is required.';
export const REJECTION_NOTICE = 'Your MindTrack registration was rejected by the Super Admin. Please review your registration details and create a new account using your PSU institutional email. You will need to verify your email and wait for Super Admin approval again.';
const validInstitution = email => /^[^\s@<>]+@psu\.edu\.ph$/i.test(String(email || ''));
export function rejectionEmailContent(baseUrl) {
  return { subject: 'MindTrack Account Registration Rejected', text: `Dear MindTrack user,\n\n${REJECTION_NOTICE}\n\nRegister again: ${baseUrl}/register\n\nIf you have already submitted a new registration, no further action is needed for this notice. If you need assistance, please contact the PSU Lingayen Guidance Office.\n\nRegards,\nMindTrack Super Admin\nPSU Lingayen Guidance Office\n\nThis is an automated notification. Please do not reply.` };
}
export async function queueRejectionEmail(conn, account, saveDoc, now = Date.now()) {
  if (!validInstitution(account.email)) return 'not-eligible';
  // One durable job per rejected account. A later registration gets a new account ID.
  await saveDoc(conn, REJECTION_OUTBOX, account.id, { ...newNotificationEmailJob(account.id, account.id, now), email: account.email });
  return 'queued';
}
export function canReleaseRejectedRegistration(existing) {
  return Boolean(existing && existing.approval_status === 'Rejected' && existing.disabled && ['student','teaching','non_teaching','counselor'].includes(existing.role));
}
export async function assertRegistrationEmailAvailable(conn, email) {
  const [[existing] = []] = await conn.execute('SELECT id,approval_status,disabled,role FROM accounts WHERE email=?', [email]);
  if (existing && !canReleaseRejectedRegistration(existing)) {
    throw Object.assign(new Error('Email already exists. Please log in, resend verification, or reset your password.'), {status:409, code:'auth/email-already-in-use'});
  }
}
export async function releaseRejectedRegistration(conn, email, { row, saveDoc }, now = new Date().toISOString()) {
  const [[existing] = []] = await conn.execute('SELECT * FROM accounts WHERE email=? FOR UPDATE', [email]);
  if (!existing) return false;
  // Never replace an approved, pending, active, or protected account. A disabled account alone is not enough.
  if (!canReleaseRejectedRegistration(existing)) {
    throw Object.assign(new Error('This institutional email is already registered.'), { status:409, code:'auth/email-already-in-use' });
  }
  // Preserve the historical ID and records; only release the unique login-email slot.
  // The reserved .invalid address cannot be registered or used for sending email.
  const profile = await row(conn, 'profiles', existing.id, true);
  await saveDoc(conn, 'rejectedRegistrationArchive', existing.id, {
    originalEmail: existing.email, role: existing.role, releasedAt: now,
    rejectedAt: profile?.data?.rejectedAt || null, rejectedBy: profile?.data?.rejectedBy || null,
    rejectionReason: profile?.data?.rejectionReason || null
  });
  await conn.execute('DELETE FROM sessions WHERE account_id=?', [existing.id]);
  await conn.execute('DELETE FROM auth_tokens WHERE account_id=?', [existing.id]);
  await conn.execute('UPDATE accounts SET email=? WHERE id=?', [`${existing.id}@rejected.invalid`, existing.id]);
  return true;
}

// Inject dependencies so the same worker logic can be exercised with a transactional test DB.
export async function processRejectionEmail(jobId, { transaction, row, saveDoc, deliver, readAccount, baseUrl, clock = Date.now, logFailure = () => {} }) {
  const job = await transaction(async conn => {
    const prev = await row(conn, REJECTION_OUTBOX, jobId, true);
    const now = clock();
    if (!prev || !dueEmailJob(prev.data, now)) return null;
    const next = { ...prev.data, state:'sending', leaseId:randomUUID(), leaseUntil:now+180_000, attempts:Number(prev.data.attempts||0)+1 };
    await saveDoc(conn, REJECTION_OUTBOX, jobId, next, prev);
    return next;
  });
  if (!job) return 'not-due';
  let state = 'sent';
  try {
    const account = await readAccount(job.recipientId);
    if (!account || account.approval_status !== 'Rejected' || !account.disabled || !validInstitution(job.email)) state = 'cancelled';
    else await deliver({to:job.email,...rejectionEmailContent(baseUrl())});
  } catch (error) {
    state = 'pending';
    logFailure(error);
  }
  await transaction(async conn => {
    const prev = await row(conn, REJECTION_OUTBOX, jobId, true);
    if (!prev || prev.data.state !== 'sending' || prev.data.leaseId !== job.leaseId) return;
    const now = clock();
    const next = {...prev.data,state,leaseId:'',leaseUntil:0,nextAttemptAt:state==='pending'?nextEmailRetry(job.attempts,now):0,
      sentAt:state==='sent'?new Date(now).toISOString():null};
    // Remove the duplicated email address once no further delivery is needed.
    if (state !== 'pending') delete next.email;
    await saveDoc(conn, REJECTION_OUTBOX, jobId, next, prev);
  });
  return state;
}
