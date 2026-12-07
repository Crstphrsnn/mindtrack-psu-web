// Server-generated notifications: created after authorization and doc saving,
// within the SAME MySQL transaction. No client-controlled notification recipients.
import { randomUUID } from 'node:crypto';
import { row, saveDoc } from './db.js';
import { planIncomingCounselorNotifications } from './incomingNotificationPlan.js';
import { queueNotificationEmail } from './notificationEmailOutbox.mjs';

const clean = (value, max = 100) => String(value ?? '').trim().slice(0, max);
function conflict(message, code = 'notification/invalid-assignment') {
  const error = new Error(message);
  error.status = 409;
  error.code = code;
  return error;
}
async function eligibleCounselor(conn, id) {
  const [[candidate] = []] = await conn.execute(
    "SELECT id FROM accounts WHERE id=? AND role='counselor' AND approval_status='Approved' AND disabled=0 AND email_verified_at IS NOT NULL", [id]
  );
  return Boolean(candidate);
}
async function canonicalReferralCounselor(conn, department) {
  const selectedCollege = clean(department,255).toLowerCase();
  const oldCollege = 'college of hospitality and tourism management';
  const newCollege = 'college of tourism and hospitality management';
  const acceptedNames = [oldCollege, newCollege].includes(selectedCollege)
    ? [oldCollege, newCollege] : [selectedCollege];
  const [candidates] = await conn.execute(
    `SELECT a.id FROM counselor_assignments ca
     JOIN accounts a ON a.id=ca.counselor_id
     WHERE ca.active=1 AND ca.active_department IN (${acceptedNames.map(() => '?').join(',')})
       AND a.role='counselor' AND a.approval_status='Approved' AND a.disabled=0
       AND a.email_verified_at IS NOT NULL`,
    acceptedNames
  );
  if (candidates.length !== 1) throw conflict('Exactly one active counselor must be assigned to the selected college/office.', 'referral/no-unique-counselor');
  return candidates[0].id;
}

export async function persistIncomingCounselorNotifications(conn, actor, beforeMap, afterMap, keys) {
  const planned = planIncomingCounselorNotifications(actor, beforeMap, afterMap, keys);
  if (!planned.length) return 0;
  const sender = (await row(conn, 'profiles', actor.id))?.data || {};
  const senderName = clean(sender.name, 100) || (actor.role === 'student' ? 'A student' : 'A staff member');
  const senderRole = actor.role;
  const now = new Date().toISOString();
  for (const item of planned) {
    let recipient;
    if (item.collection === 'referrals') {
      // The *selected college* is the authority, not a client-supplied counselor ID.
      recipient = await canonicalReferralCounselor(conn, item.department);
      if (recipient !== item.assignedCounselorId) {
        throw conflict('The selected college counselor assignment changed. Refresh the form and submit again.', 'referral/counselor-changed');
      }
    } else if (item.collection === 'consultations') {
      // Preferred counselor is validated by the document write policy and account status.
      recipient = item.assignedCounselorId;
      const directory = await row(conn, 'counselorDirectory', recipient);
      if (!directory?.data?.active || !await eligibleCounselor(conn, recipient)) {
        throw conflict('The preferred counselor is no longer available. Select another active counselor.', 'student/invalid-counselor');
      }
    } else {
      // Students' counselor comes from their server-owned profile, including transfers.
      recipient = clean(sender.assignedCounselorId, 128);
      if (!recipient || recipient !== item.assignedCounselorId || !await eligibleCounselor(conn, recipient)) {
        throw conflict('The student has no valid assigned Guidance Counselor. Ask the Super Admin to check the assignment.', 'student/invalid-counselor');
      }
    }
    if (!recipient || recipient === actor.id) continue;
    let message;
    if (item.notificationType === 'urgent_referral') {
      message = 'You have an urgent referral request. Open Referrals to review it.';
    } else if (item.collection === 'referrals') {
      const role = senderRole === 'non_teaching' ? 'Non-teaching' : 'Teaching';
      message = `${senderName} (${role}) submitted a referral for ${item.department}. Open Referrals to review.`;
    } else if (item.collection === 'assessments') {
      message = `${senderName} submitted a psychological assessment. Open Assessment Cases to review.`;
    } else {
      message = item.notificationType === 'urgent_counseling_request' ? 'You have an urgent counseling request. Open Counseling Requests to review it.' : 'You have a new counseling request. Open Counseling Requests to review it.';
    }
    // No assessment answers, scores, counseling concerns, or private notes in notifications.
    const notificationId = randomUUID();
    await saveDoc(conn, 'notifications', notificationId, {
      ownerId: recipient,
      title: item.title, message,
      notificationType: item.notificationType,
      sourceType: item.sourceType,
      sourceId: item.id,
      targetPath: item.targetPath,
      senderId: actor.id,
      senderRole,
      senderName: item.collection === 'consultations' || item.collection === 'referrals' ? '' : senderName,
      read: false, cleared: false,
      createdAt: now,
    });
    await queueNotificationEmail(conn, notificationId, recipient);
  }
  return planned.length;
}
