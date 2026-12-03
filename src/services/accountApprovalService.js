import { api } from './api';
import { requireCurrentProfile, requireRole, dispatchMindTrackEvent } from './firebaseData';

export async function getMyAccountApprovalStatus() {
  return String((await requireCurrentProfile()).approvalStatus || 'Pending approval');
}
export async function approveMindTrackAccount(userId) {
  await requireRole('super_admin');
  if(!userId) throw new Error('User ID is required.');
  const path=`/accounts/${encodeURIComponent(userId)}/approve`;
  let result;
  try { result = await api(path,{method:'POST'}); }
  catch(error) {
    if (error.code !== 'counselor/demo-replacement-confirmation') throw error;
    if (!window.confirm(error.message)) return false;
    result = await api(path,{method:'POST',body:{replaceDemoCounselor:true}});
  }
  dispatchMindTrackEvent('mindtrack:profiles-changed');
  dispatchMindTrackEvent('mindtrack:account-approvals-changed');
  dispatchMindTrackEvent('mindtrack:counselor-directory-changed');
  dispatchMindTrackEvent('mindtrack:mysql-changed');
  return result;
}

// MINDTRACK_REJECT_APPROVAL_V1
export async function rejectMindTrackAccount(userId, reason = '') {
  await requireRole('super_admin');
  if (!userId) throw new Error('User ID is required.');
  const result = await api(`/accounts/${encodeURIComponent(userId)}/reject`,{method:'POST',body:{reason:String(reason).trim().slice(0,500)}});
  dispatchMindTrackEvent('mindtrack:profiles-changed');
  dispatchMindTrackEvent('mindtrack:account-approvals-changed');
  dispatchMindTrackEvent('mindtrack:mysql-changed');
  return result;
}
