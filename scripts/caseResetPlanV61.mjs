// Pure allowlist for an authorized test-data reset. No account/profile mutations.
export const RESET_COLLECTIONS = Object.freeze([
  'assessments','assessmentProgress','assessmentLocks','consultations',
  'counselingNotes','counselingSessions','sessionNotes','counselingScheduleSlots',
  'counselingActiveLocks','referrals','referralNotes',
]);
const ONLINE_TYPES = new Set(['assessment','consultation','referral']);
export function planCaseReset({ references = [], includeWalkIns = false } = {}) {
  const collections = [...RESET_COLLECTIONS, ...(includeWalkIns ? ['individualInventory'] : [])];
  const cases = new Set(references.filter(r => ['assessments','consultations','referrals'].includes(r.collection) || includeWalkIns && r.collection === 'individualInventory').map(r=>r.id));
  const pendingTransfers = references.filter(r=>r.collection === 'transferRequests' && r.status === 'Pending approval' && r.consultationId && cases.has(r.consultationId)).map(r=>r.id);
  const pendingSet = new Set(pendingTransfers);
  const notificationIds = references.filter(r => r.collection === 'notifications' && (
    ONLINE_TYPES.has(r.sourceType) || (r.sourceType === 'schedule' && cases.has(r.sourceId)) ||
    (includeWalkIns && r.sourceType === 'walkin') ||
    (r.sourceType === 'transfer' && pendingSet.has(r.sourceId)) ||
    (r.consultationId && cases.has(r.consultationId))
  )).map(r=>r.id);
  const notificationSet = new Set(notificationIds);
  const outboxIds = references.filter(r=>r.collection === 'notificationEmailOutbox' && notificationSet.has(r.notificationId || r.id)).map(r=>r.id);
  return { collections, pendingTransfers, notificationIds, outboxIds };
}
