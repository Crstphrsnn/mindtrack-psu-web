// Pure status-notification planning; safe to unit test without a MySQL connection.
import { INVENTORY_STATUSES, APPOINTMENT_STATUSES } from '../src/utils/inventoryStatus.mjs';
import { walkInStatusPath } from '../src/utils/walkInNotificationV49.mjs';
const validLinkedId = value => typeof value === 'string' && /^[A-Za-z0-9_:-]{1,128}$/.test(value);
const clean = value => String(value ?? '').trim().slice(0, 100);
const oldData = (before, key) => before.get(key)?.data || null;
const newData = (after, key) => after.get(key) || null;

export function planStatusNotifications(actor, beforeMap, afterMap, keys) {
  if (!actor || !['counselor', 'super_admin'].includes(actor.role)) return [];
  const planned = new Map();
  for (const key of keys) {
    const slash = key.indexOf('/');
    if (slash < 1) continue;
    const collection = key.slice(0, slash);
    if (!['assessments', 'consultations', 'counselingSessions', 'referrals', 'individualInventory'].includes(collection)) continue;
    const before = oldData(beforeMap, key);
    const after = newData(afterMap, key);
    // Existing collections notify on updates only. A newly created, linked walk-in
    // record can also notify when it includes explicitly student-visible remarks.
    if (!after || (!before && collection !== 'individualInventory')) continue;
    // Walk-in records use a server-validated studentId, not ownerId. Never infer
    // a recipient from a name, email, student number or edited form field.
    if (collection === 'individualInventory') {
      const studentId = before ? before.studentId : after.studentId;
      if (actor.role !== 'counselor' || !validLinkedId(studentId) ||
          studentId !== after.studentId || studentId === actor.id ||
          !INVENTORY_STATUSES.includes(after.status)) continue;
      const remarks = typeof after.counselorRemarks === 'string' ? after.counselorRemarks.trim() : '';
      const previousRemarks = typeof before?.counselorRemarks === 'string' ? before.counselorRemarks.trim() : '';
      const remarksChanged = remarks !== previousRemarks;
      const statusChanged = Boolean(before) && clean(before.status) !== after.status;
      const scheduleChanged = Boolean(before) && APPOINTMENT_STATUSES.includes(after.status) &&
        (String(before.date ?? '') !== String(after.date ?? '') ||
         String(before.time ?? '') !== String(after.time ?? ''));
      if (!statusChanged && !scheduleChanged && !remarksChanged) continue;
      const documentId = key.slice(slash + 1);
      const targetPath = walkInStatusPath(after.status);
      planned.set(`walkin/${documentId}`, {
        ownerId: studentId, sourceType: 'walkin', sourceId: documentId,
        targetPath, notificationType: 'walkin_update',
        title: remarksChanged && !statusChanged && !scheduleChanged ? 'Counselor remarks updated' : 'Walk-in counseling updated',
        // Never put the actual remarks or confidential notes in notifications or email.
        message: !remarksChanged ? (statusChanged
          ? `Your linked walk-in counseling status is now: ${after.status}. Sign in to view your counseling record.`
          : 'Your linked walk-in counseling appointment schedule has changed. Open Counseling to view your updated record.')
          : [statusChanged ? `Your linked walk-in counseling status is now: ${after.status}.` : '',
            scheduleChanged ? 'Your linked walk-in counseling appointment schedule has changed.' : '',
            remarks ? 'Your counselor has posted or updated remarks.' : 'Your counselor has cleared the remarks.',
            'Sign in to view your counseling record.'].filter(Boolean).join(' '),
      });
      continue;
    }
    const from = clean(before.status);
    const to = clean(after.status);
    const statusChanged = Boolean(to) && from !== to;
    const scheduleChanged = collection !== 'assessments' &&
      (String(before.date ?? '') !== String(after.date ?? '') || String(before.time ?? '') !== String(after.time ?? ''));
    const newlyReviewed = collection === 'assessments' && before.reviewed !== true && after.reviewed === true;
    if (!statusChanged && !scheduleChanged && !newlyReviewed) continue;
    const ownerId = clean(before.ownerId || after.ownerId);
    if (!ownerId || ownerId === actor.id) continue;
    const documentId = key.slice(slash + 1);
    if (collection === 'referrals') {
      if (!statusChanged) continue;
      planned.set(`referral/${documentId}`, {
        ownerId, sourceType: 'referral', sourceId: documentId, targetPath: '/referrals',
        notificationType: 'referral_update', title: 'Referral status updated',
        message: `Your referral status is now: ${to}. Open Referrals for details.`,
      });
    } else if (collection === 'assessments') {
      planned.set(`assessment/${documentId}`, {
        ownerId, sourceType: 'assessment', sourceId: documentId, targetPath: '/monitoring',
        notificationType: 'assessment_update', title: 'Psychological assessment updated',
        message: statusChanged ? `Your psychological assessment status is now: ${to}. Open Monitoring for details.` :
          'Your psychological assessment has been reviewed. Open Monitoring for details.',
      });
    } else {
      const consultationId = collection === 'consultations' ? documentId : clean(before.consultationId || after.consultationId);
      if (!consultationId) continue;
      const dedupKey = `consultation/${consultationId}`;
      // Prefer the overall request update when the same batch also changes a session.
      if (collection === 'counselingSessions' && planned.has(dedupKey)) continue;
      planned.set(dedupKey, {
        ownerId, sourceType: 'consultation', sourceId: consultationId, consultationId,
        targetPath: '/consultations', notificationType: 'counselor_update',
        title: collection === 'consultations' ? 'Counseling request updated' : 'Counseling session updated',
        message: statusChanged ? `Your counseling status is now: ${to}. Open Counseling for details.` :
          'Your counseling appointment schedule has changed. Open Counseling for details.',
      });
    }
  }
  return [...planned.values()];
}

