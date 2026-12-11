import { counselingUrgencyForConcern as counselingUrgency, counselingUrgencyRank as rankForConcern, isRoleConflictRelevantConcern as academicCounselingConcern } from "../src/config/counselingUrgency.js";
import { assessmentNextEligibleMillis } from "../src/utils/assessmentCooldown.mjs";
import { isTerminatedWalkIn, WALK_IN_NOTE_FIELDS } from '../src/utils/walkInSessionsV57.mjs';
import { isFinalReferralStatus } from '../src/utils/referralFields.mjs';
import { validateInventoryTransition } from '../src/utils/inventoryStatus.mjs';
import { isCollegeCounselorStudent } from '../src/utils/collegeCounselorStudentAccess.mjs';
// Equivalent server-side policies for MindTrack's legacy Firestore collections.
// No client-supplied role or owner ID is trusted for authorization.
export const COLLECTIONS = new Set([
  'profiles','privateProfiles','registrationPrivacyConsents','counselorDirectory',
  'assessments','assessmentLocks','assessmentProgress','consultations',
  'counselingNotes','counselingSessions','sessionNotes','counselingScheduleSlots',
  'counselingActiveLocks','referrals','referralNotes','notifications',
  'feedback','transferRequests','studentVacantSlots','individualInventory',
]);
const staffRoles = ['teaching','non_teaching','faculty','personnel'];
const self = (u,id) => Boolean(u && u.id === id);
const approved = u => u && u.approval_status === 'Approved' && !u.disabled && u.email_verified_at;
const admin = u => approved(u) && u.role === 'super_admin';
const counselor = u => approved(u) && u.role === 'counselor';
const student = u => approved(u) && u.role === 'student';
const staff = u => approved(u) && staffRoles.includes(u.role);
const owns = (u,d) => approved(u) && d?.ownerId === u.id;
const keysOnly = (old, next, allowed) => [...new Set([...Object.keys(old || {}),...Object.keys(next || {})])].every(key =>
  JSON.stringify(old?.[key]) === JSON.stringify(next?.[key]) || allowed.includes(key));
const hasChanged = (old, next, field) => JSON.stringify(old?.[field]) !== JSON.stringify(next?.[field]);
const same = (a,b) => String(a || '') === String(b || '');
const counselingUrgencyRank = concern => rankForConcern(counselingUrgency(concern));
const cooldownEligible = lock => {
  if (!lock || lock.earlyReassessmentAllowed === true || lock.status === 'Eligible') return true;
  const status = String(lock.status || '').trim();
  if (!['Cooldown','Concluded','Completed'].includes(status)) return false;
  const next = assessmentNextEligibleMillis(lock);
  return Number.isFinite(next) && Date.now() >= next;
};

export async function permitted({ conn, user, collection, id, action, before, after, lookup }) {
  const data = action === 'read' || action === 'delete' ? before : after;
  if (!COLLECTIONS.has(collection)) return false;
  if (collection === 'counselorDirectory' && action === 'read') return data?.active === true || approved(user);
  if (!user) return false;
  if (action === 'read' && collection === 'registrationPrivacyConsents' && self(user,id)) return true;
  if (!approved(user)) return false; // Pending accounts can only use /api/auth/* endpoints.
  const isAdmin = admin(user), isCounselor = counselor(user);
  const profileOf = async uid => (await lookup('profiles', uid))?.data || {};
  const assignedToMe = async uid => isCounselor && (await profileOf(uid)).assignedCounselorId === user.id;
  const historicalCase = record => isCounselor && Array.isArray(record?.previousCounselorIds) &&
    record.previousCounselorIds.includes(user.id);
  // Only student profiles from the counselor's own college are visible.
  // The college is obtained from the authenticated counselor's stored profile,
  // never from a request parameter or client-supplied role.
  const collegeStudentAssignedToMe = async uid => {
    if (!isCounselor || !uid) return false;
    const [target, ownProfile] = await Promise.all([profileOf(uid), profileOf(user.id)]);
    return isCollegeCounselorStudent(
      { ...target, id: uid },
      { ...ownProfile, id: user.id, role: user.role }
    );
  };
  const currentOrFormerStudent = async uid => {
    if (!isCounselor || !uid) return false;
    const target = await profileOf(uid);
    if (target.assignedCounselorId === user.id && target.lastTransferRequestId) return true;
    return Array.isArray(target.previousCounselorIds) && target.previousCounselorIds.includes(user.id);
  };
  const consultation = async cid => (await lookup('consultations', cid))?.data || {};
  const caseOwnedByCounselor = async cid => isCounselor && (await consultation(cid)).assignedCounselorId === user.id;
  const transferOk = async (tid, ownerId, cid = null) => {
    const x = (await lookup('transferRequests', tid))?.data || {};
    return isCounselor && x.status === 'Approved' && x.ownerId === ownerId &&
      x.targetCounselorId === user.id && x.approvedById === user.id &&
      (cid == null || x.consultationId === cid);
  };
  // Profile/case reassignment is permitted only as part of an explicitly approved
  // transfer. Ordinary status changes, remarks edits, and profile edits stay denied.
  const adminTransferOk = async (tid, ownerId, cid = null, targetId = '') => {
    const x = (await lookup('transferRequests', tid))?.data || {};
    return isAdmin && x.status === 'Approved' && x.ownerId === ownerId &&
      x.targetCounselorId === targetId && x.approvedById === user.id &&
      (cid == null || x.consultationId === cid);
  };
  switch (collection) {
    case 'profiles':
      if (action === 'read') return self(user,id) || isAdmin || await collegeStudentAssignedToMe(id) || await currentOrFormerStudent(id);
      if (action === 'delete') return false;
      if (action === 'update') return false; // Transfer mutations are server-owned and atomic.
      return false; // Public registration is a separate secure endpoint.
    case 'privateProfiles':
      if (action === 'read') return self(user,id) || isAdmin || await collegeStudentAssignedToMe(id) ||
        (await assignedToMe(id) && Boolean((await profileOf(id)).lastTransferRequestId));
      return self(user,id) && action !== 'delete';
    case 'registrationPrivacyConsents': return action === 'read' ? self(user,id) || isAdmin : action === 'delete' && isAdmin;
    case 'counselorDirectory': return isAdmin && action !== 'read';
    case 'assessments':
      if (action === 'create') return student(user) && after.ownerId === user.id &&
        !after.lastTransferRequestId && !Array.isArray(after.previousCounselorIds) &&
        after.assignedCounselorId === (await profileOf(user.id)).assignedCounselorId;
      if (action === 'read') return owns(user,before) || isAdmin || await assignedToMe(before?.ownerId) || historicalCase(before);
      if (action === 'delete' || isAdmin) return false; // Super Admin: assessments are strictly read-only.
      return (await assignedToMe(before?.ownerId)) && keysOnly(before,after,['status','counselorRemarks','reviewed','reviewedById','reviewedByName','reviewedByRole','updatedAt']);
    case 'assessmentLocks':
      if (action === 'read') return self(user,id) || isAdmin || await assignedToMe(id);
      if (action === 'delete' || isAdmin && action !== 'read') return false;
      if (action === 'create') return self(user,id) && student(user) && after.ownerId === id && after.status === 'Active';
      return (await assignedToMe(id)) && keysOnly(before,after,['status','concludedAt','nextEligibleAt','earlyReassessmentAllowed','updatedAt']) ||
        self(user,id) && student(user) && ['Eligible','Concluded','Completed','Cooldown'].includes(before.status) && after.status === 'Active' && cooldownEligible(before) &&
        keysOnly(before,after,['ownerId','latestAssessmentId','status','earlyReassessmentAllowed','nextEligibleAt','createdAt','updatedAt']);
    // A student may clear their own draft, including the atomic submit transaction.
    // Other users (including Super Admin) cannot delete or read this draft.
    case 'assessmentProgress': return student(user) && self(user,id) &&
      (action === 'delete' ? !before || before.ownerId === user.id : action === 'read' ? !before || before.ownerId === user.id : after?.ownerId === user.id);
    case 'consultations': {
      const validPreferredCounselor = async rowData => {
        const preferredId = String(rowData?.preferredCounselorId || rowData?.assignedCounselorId || '');
        if (!preferredId || preferredId !== String(rowData?.assignedCounselorId || '')) return false;
        const directory = (await lookup('counselorDirectory', preferredId))?.data || {};
        if (directory.active !== true) return false;
        if (rowData.urgencyLevel !== counselingUrgency(rowData.category) || Number(rowData.urgencyRank) !== counselingUrgencyRank(rowData.category)) return false;
        const academic = academicCounselingConcern(rowData.category);
        if (rowData.roleConflictChecked !== academic) return false;
        if (rowData.roleConflictDeclared !== false) return false;
        return true;
      };
      if (action === 'create') return student(user) && after.ownerId === user.id &&
        !after.lastTransferRequestId && !Array.isArray(after.previousCounselorIds) &&
        after.status === 'Pending approval' && String(after.counselorRemarks || '') === '' &&
        await validPreferredCounselor(after);
      if (action === 'read') return owns(user,before) || isAdmin || isCounselor && (before.assignedCounselorId === user.id || historicalCase(before));
      if (isAdmin) return false;
      if (isCounselor && before.assignedCounselorId === user.id && keysOnly(before,after,['status','counselorRemarks','date','time','sessionNumber','lastSessionNumber','updatedAt'])) return true;
      return owns(user,before) && ['Pending approval','Pending','Requested'].includes(before.status) && after.ownerId === before.ownerId && after.status === before.status && await validPreferredCounselor(after) &&
        keysOnly(before,after,['mode','date','time','category','concern','message','preferredCounselorId','preferredCounselorName','preferredCounselorDepartment','assignedCounselorId','assignedCounselorName','assignedCounselorDepartment','urgencyLevel','urgencyRank','roleConflictChecked','roleConflictDeclared','updatedAt']);
    }
    case 'counselingNotes':
      return !isAdmin && action !== 'delete' && await caseOwnedByCounselor(id);
    case 'counselingSessions': {
      const cid = data?.consultationId || before?.consultationId;
      const c = await consultation(cid);
      if (action === 'read') return isAdmin || c.ownerId === user.id || isCounselor && (c.assignedCounselorId === user.id || historicalCase(c));
      return !isAdmin && action !== 'delete' && isCounselor && c.assignedCounselorId === user.id;
    }
    case 'sessionNotes': {
      const session = (await lookup('counselingSessions',id))?.data || {};
      return !isAdmin && action !== 'delete' && await caseOwnedByCounselor(session.consultationId);
    }
    case 'counselingScheduleSlots': {
      if (action === 'read') return true;
      if (isAdmin) return false;
      if (action === 'create') {
        return isCounselor && after.counselorId === user.id && after.state === 'booked' && await caseOwnedByCounselor(after.consultationId);
      }
      if (action === 'update') return isCounselor && before.counselorId === user.id && after.counselorId === user.id &&
        before.consultationId === after.consultationId && after.state === 'booked';
      if (isCounselor && before.counselorId === user.id) return true;
      const c = await consultation(before.consultationId);
      return action === 'delete' && student(user) && before.ownerId === user.id && before.state === 'held' && c.ownerId === user.id;
    }
    case 'counselingActiveLocks': {
      if (action === 'read') {
        if (self(user,id) || isAdmin || await assignedToMe(id)) return true;
        // A student's preferred counselor can differ from their profile assignment.
        // Follow-up booking and termination must read this lock before the atomic
        // transaction. Grant access only to the counselor of the linked case,
        // using the stored lock and consultation (never a client-supplied owner).
        if (!isCounselor || before?.ownerId !== id || !before?.consultationId) return false;
        const linkedCase = await consultation(before.consultationId);
        return linkedCase.ownerId === id && linkedCase.assignedCounselorId === user.id;
      }
      if (isAdmin) return false;
      if (action === 'delete') return false;
      const c = await consultation(after.consultationId);
      return self(user,id) && student(user) && after.ownerId === id && after.active === true && c.ownerId === id ||
        (isCounselor && after.ownerId === id && after.active === false && c.ownerId === id && c.assignedCounselorId === user.id);
    }
    case 'individualInventory': {
      // Admin can see ONLY the server-redacted case overview, not confidential notes.
      // Counselor access follows current assignment; transfers revoke old editing access.
      if (action === 'read' && isAdmin) return true;
      if (!isCounselor) return false;
      if (action === 'read') {
        if (before?.studentId) return await assignedToMe(before.studentId);
        return (before?.assignedCounselorId || before?.createdById) === user.id;
      }
      if (action === 'create') {
        const allowedKeys = new Set(['studentId','createdById','createdAt','updatedAt',
          'studentName','studentNumber','studentEmail','address','college','program','age','sex','civilStatus','contactNumber',
          'emergencyName','emergencyAddress','emergencyContact','emergencyOccupation',
          'emergencyRelationship','counselorRemarks','caseHistory','sessionSummary','counselorObservation','recommendations',
          'status','date','time','sessionNumber','sessionHistory']);
        if (Object.keys(after || {}).some(key => !allowedKeys.has(key))) return false;
        if (Object.entries(after || {}).some(([key,value]) =>
          !['sessionNumber','sessionHistory'].includes(key) && (typeof value !== 'string' || value.length > (['counselorRemarks','caseHistory','sessionSummary','counselorObservation','recommendations'].includes(key) ? 5000 : 300)))) return false;
        if (after?.createdById !== user.id || !after?.studentName?.trim() || !validateInventoryTransition(null,after)) return false;
        if (after.studentEmail && !/^[^\s@]+@psu\.edu\.ph$/i.test(after.studentEmail)) return false;
        if (after.studentNumber && !/^[A-Za-z0-9\s-]{3,60}$/.test(after.studentNumber)) return false;
        return !after.studentId || await assignedToMe(after.studentId);
      }
      if (action === 'delete' || !before || !after) return false;
      if (before.studentId ? !(await assignedToMe(before.studentId)) : (before.assignedCounselorId || before.createdById) !== user.id) return false;
      const editable = [
        'studentName','studentNumber','studentEmail','address','college','program','age','sex','civilStatus','contactNumber',
        'emergencyName','emergencyAddress','emergencyContact','emergencyOccupation',
        'emergencyRelationship','counselorRemarks','caseHistory','sessionSummary','counselorObservation',
        'recommendations','status','date','time','sessionNumber','sessionHistory','updatedAt'
      ];
      if (isTerminatedWalkIn(before) && WALK_IN_NOTE_FIELDS.some(key=>!same(before[key],after[key]))) return false;
      if (WALK_IN_NOTE_FIELDS.some(key=>Object.hasOwn(after,key) && (typeof after[key]!=='string' || after[key].length>5000))) return false;
      return same(before.createdById,after.createdById) && same(before.studentId,after.studentId) &&
        (!after.studentEmail || /^[^\s@]+@psu\.edu\.ph$/i.test(after.studentEmail)) &&
        (!after.studentNumber || /^[A-Za-z0-9\s-]{3,60}$/.test(after.studentNumber)) &&
        (!Object.hasOwn(after,'counselorRemarks') || (typeof after.counselorRemarks === 'string' && after.counselorRemarks.length <= 5000)) &&
        keysOnly(before,after,editable) && String(after.studentName || '').trim().length >= 2 &&
        validateInventoryTransition(before,after);
    }
    case 'referrals':
      if (action === 'create') return staff(user) && after.ownerId === user.id;
      if (action === 'read') return owns(user,before) || isAdmin || isCounselor && before.assignedCounselorId === user.id;
      if (action === 'delete' || isAdmin) return false; // Referrals are read-only for Super Admin.
      return isCounselor && before.assignedCounselorId === user.id &&
        (!isFinalReferralStatus(before.status) || !hasChanged(before,after,'status')) &&
        keysOnly(before,after,['status','remarks','counselorRemarks','actionTaken','updatedAt']);
    case 'referralNotes':
      return !isAdmin && action !== 'delete' && isCounselor && (await lookup('referrals',id))?.data?.assignedCounselorId === user.id;
    case 'notifications':
      if (action === 'create') return after.senderId === user.id;
      if (action === 'read') return owns(user,before) || isAdmin;
      if (action === 'delete') return isAdmin;
      return owns(user,before) && after.ownerId === before.ownerId && keysOnly(before,after,['read','readAt','cleared','clearedAt']);
    case 'feedback':
      if (action === 'create') return after.ownerId === user.id;
      return action === 'read' && (owns(user,before) || isAdmin);
    case 'transferRequests': {
      if (action === 'read') return isAdmin || isCounselor && (before.requestedById === user.id || before.targetCounselorId === user.id);
      if (action === 'create') return isAdmin || isCounselor && after.requestedById === user.id && (await profileOf(after.ownerId)).assignedCounselorId === user.id && after.targetCounselorId !== user.id;
      if (action === 'delete') return isAdmin;
      // Require a real reason for cancellation/decline, even for direct API calls.
      if (typeof after?.cancellationReason !== 'string' || after.cancellationReason.trim().length < 3 || after.cancellationReason.length > 1000) return false;
      if (isAdmin) return before?.status === 'Pending approval' && after?.status === 'Cancelled' &&
        after.cancelledById === user.id && keysOnly(before,after,['status','cancellationReason','cancelledById','updatedAt']);
      if (!isCounselor || before.status !== 'Pending approval') return false;
      // Approved state is set only by POST /api/transfers/apply.
      return (before.requestedById === user.id || before.targetCounselorId === user.id) && after.status === 'Cancelled' && after.cancelledById === user.id && keysOnly(before,after,['status','cancellationReason','cancelledById','updatedAt']);
    }
    case 'studentVacantSlots': return action === 'read' ? self(user,id) || isAdmin || await assignedToMe(id) :
      action === 'delete' ? isAdmin || self(user,id) && student(user) : self(user,id) && student(user);
    default: return false;
  }
}
export function requireAccess(value, message = 'You are not authorized to access this resource.') {
  if (value) return;
  const error = new Error(message);
  error.status = 403;
  error.code = 'permission-denied';
  throw error;
}
export { admin, approved };
