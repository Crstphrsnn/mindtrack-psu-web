// MindTrack staging fix: pure plan for notifications generated from successful document CREATES.
// Not a public API; never trusts client-supplied sender identities.
const trim = (v, max = 255) => String(v ?? '').trim().slice(0, max);
const KINDS = Object.freeze({
  assessments: { role: 'student', sourceType: 'assessment', title: 'New psychological assessment', targetPath: '/cases', notificationType: 'new_assessment' },
  consultations: { role: 'student', sourceType: 'consultation', title: 'New counseling request', targetPath: '/counseling-requests', notificationType: 'new_counseling_request' },
  referrals: { role: 'staff', sourceType: 'referral', title: 'New referral received', targetPath: '/referrals', notificationType: 'new_referral' },
});
const staffRoles = new Set(['teaching','non_teaching','faculty','personnel']);

export function planIncomingCounselorNotifications(actor, beforeMap, afterMap, keys) {
  if (!actor?.id) return [];
  const plan = [];
  for (const key of keys) {
    const slash = key.indexOf('/');
    if (slash < 1) continue;
    const collection = key.slice(0, slash);
    const config = KINDS[collection];
    if (!config) continue;
    const before = beforeMap.get(key);
    const after = afterMap.get(key);
    if (!after || typeof after !== 'object') continue;
    const previous = before?.data || before;
    // A student may change the preferred counselor or escalate urgency while pending.
    const changedPending = collection === 'consultations' && previous &&
      ['Pending approval','Pending','Requested'].includes(previous.status) &&
      (previous.assignedCounselorId !== after.assignedCounselorId ||
       (previous.urgencyLevel !== 'Urgent' && after.urgencyLevel === 'Urgent'));
    if (before && !changedPending) continue;
    if (config.role === 'student' ? actor.role !== 'student' : !staffRoles.has(actor.role)) continue;
    if (trim(after.ownerId) !== actor.id) continue;
    const assignedCounselorId = trim(after.assignedCounselorId, 128);
    if (!assignedCounselorId) continue; // No valid recipient; original authorization still applies.
    plan.push({
      collection, id: key.slice(slash + 1),
      assignedCounselorId,
      department: trim(after.department, 255),
      ...config,
      ...(collection === 'consultations' && after.urgencyLevel === 'Urgent' ? {title:'Urgent counseling request', notificationType:'urgent_counseling_request'} : {}),
      ...(collection === 'referrals' && after.urgency === 'Urgent' ? {title:'Urgent referral request', notificationType:'urgent_referral'} : {}),
    });
  }
  return plan;
}
