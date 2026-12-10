import test from 'node:test';
import assert from 'node:assert/strict';
import { permitted } from '../server/security.js';

const base = { approval_status: 'Approved', email_verified_at: '2026-12-01', disabled: 0 };
const preferred = { ...base, id: 'preferred', role: 'counselor' };
const home = { ...base, id: 'home', role: 'counselor' };
const other = { ...base, id: 'other', role: 'counselor' };
const student = { ...base, id: 'student', role: 'student' };
const admin = { ...base, id: 'admin', role: 'super_admin' };
const request = { ownerId: student.id, assignedCounselorId: preferred.id, previousCounselorIds: ['other'], status: 'Scheduled for counseling', lastSessionNumber: 2 };
const activeLock = { ownerId: student.id, consultationId: 'case', active: true };
const session = { ownerId: student.id, consultationId: 'case', counselorId: preferred.id, sessionNumber: 2, status: 'Scheduled' };
const slot = { ownerId: student.id, consultationId: 'case', counselorId: preferred.id, state: 'booked' };
const docs = {
  'profiles/student': { role: 'student', assignedCounselorId: home.id },
  'consultations/case': request,
  'consultations/other-case': { ...request, assignedCounselorId: other.id },
  'consultations/unrelated': { ...request, ownerId: 'other-student' },
  'counselingSessions/session2': session,
};
const lookup = async (c, id) => docs[`${c}/${id}`] ? { data: docs[`${c}/${id}`] } : null;
const access = (user, collection, id, action, before, after = null) => permitted({ user, collection, id, action, before, after, lookup });
const readLock = (user, data = activeLock) => access(user, 'counselingActiveLocks', student.id, 'read', data);

test('preferred counselor can read the active lock for their assigned case despite a different home counselor', async () => {
  assert.equal(await readLock(preferred), true);
});
test('other or former counselor cannot read the lock for a case no longer assigned to them', async () => {
  assert.equal(await readLock(other), false);
});
test('disabled, unverified and pending preferred counselors remain denied', async () => {
  for (const change of [{ disabled: 1 }, { email_verified_at: null }, { approval_status: 'Pending approval' }]) {
    assert.equal(await readLock({ ...preferred, ...change }), false);
  }
});
test('case-scoped lock read fails on missing case, wrong case owner, or mismatched lock owner', async () => {
  for (const data of [{ ...activeLock, consultationId: 'missing' }, { ...activeLock, consultationId: 'unrelated' }, { ...activeLock, ownerId: 'other-student' }, { ...activeLock, consultationId: 'other-case' }]) {
    assert.equal(await readLock(preferred, data), false);
  }
});
test('student, home counselor and Super Admin retain existing lock read permissions', async () => {
  for (const actor of [student, home, admin]) assert.equal(await readLock(actor), true);
});
test('authorized preferred counselor can save notes and perform each follow-up termination operation', async () => {
  const operations = [
    ['sessionNotes', 'session2', 'create', null, { sessionId: 'session2', caseHistory: 'fictional note' }],
    ['counselingSessions', 'session2', 'update', session, { ...session, status: 'Terminated' }],
    ['consultations', 'case', 'update', request, { ...request, status: 'Terminated' }],
    ['counselingActiveLocks', student.id, 'update', activeLock, { ...activeLock, active: false }],
    ['counselingScheduleSlots', 'slot', 'delete', slot, null],
  ];
  assert.equal(await readLock(preferred), true);
  for (const [collection, id, action, before, after] of operations) {
    assert.equal(await access(preferred, collection, id, action, before, after), true, collection);
  }
});
test('private session notes remain inaccessible to student, admin and unrelated counselor', async () => {
  for (const actor of [student, admin, other, home]) {
    assert.equal(await access(actor, 'sessionNotes', 'session2', 'read', { sessionId: 'session2' }), false);
    assert.equal(await access(actor, 'sessionNotes', 'session2', 'create', null, { sessionId: 'session2' }), false);
  }
});
test('unrelated counselor cannot terminate the case or release its active lock', async () => {
  assert.equal(await access(other, 'consultations', 'case', 'update', request, { ...request, status: 'Terminated' }), false);
  assert.equal(await access(other, 'counselingActiveLocks', student.id, 'update', activeLock, { ...activeLock, active: false }), false);
});
