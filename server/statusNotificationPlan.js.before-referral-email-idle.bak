// Pure status-notification planning; safe to unit test without a MySQL connection.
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
    if (!['assessments', 'consultations', 'counselingSessions'].includes(collection)) continue;
    const before = oldData(beforeMap, key);
    const after = newData(afterMap, key);
    // Only notify on an authenticated, authorized UPDATE. Never notify for a new draft or delete.
    if (!before || !after) continue;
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
    if (collection === 'assessments') {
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
        targetPath: '/counseling', notificationType: 'counselor_update',
        title: collection === 'consultations' ? 'Counseling request updated' : 'Counseling session updated',
        message: statusChanged ? `Your counseling status is now: ${to}. Open Counseling for details.` :
          'Your counseling appointment schedule has changed. Open Counseling for details.',
      });
    }
  }
  return [...planned.values()];
}

