import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permitted } from '../server/security.js';
import { isFinalReferralStatus } from '../src/utils/referralFields.mjs';

const active = { approval_status: 'Approved', email_verified_at: '2026-12-01', disabled: 0 };
const counselor = { ...active, id: 'c1', role: 'counselor' };
const other = { ...active, id: 'c2', role: 'counselor' };
const admin = { ...active, id: 'admin', role: 'super_admin' };
const staff = role => ({ ...active, id: 'staff', role });
const record = (status, referrerRole = 'teaching') => ({ ownerId: 'staff', referrerRole, assignedCounselorId: 'c1', status, counselorRemarks: '' });
const access = (user, before, after, action = 'update') => permitted({user, collection: 'referrals', id: 'r1', action, before, after, lookup: async () => null});

for (const role of ['teaching', 'non_teaching']) {
  for (const finalStatus of ['Completed', 'Did not show up']) {
    test(`${role}: can close an open referral as ${finalStatus}`, async () => {
      for (const status of ['Received', 'Contacted']) {
        const before = record(status, role);
        assert.equal(await access(counselor, before, {...before, status: finalStatus}), true);
      }
    });
    test(`${role}: ${finalStatus} cannot be reopened, switched or removed`, async () => {
      const before = record(finalStatus, role);
      for (const status of ['Received', 'Contacted', 'Under review', 'In progress', 'Completed', 'Did not show up', '', null, undefined].filter(s => s !== finalStatus)) {
        assert.equal(await access(counselor, before, {...before, status}), false);
      }
      const {status: omitted, ...withoutStatus} = before;
      assert.equal(await access(counselor, before, withoutStatus), false);
    });
    test(`${role}: ${finalStatus} stays readable and remarks can be updated without changing status`, async () => {
      const before = record(finalStatus, role);
      for (const actor of [counselor, admin, staff(role)]) assert.equal(await access(actor, before, null, 'read'), true);
      assert.equal(await access(counselor, before, {...before, counselorRemarks: 'Fictional update', updatedAt: 'now'}), true);
      for (const actor of [other, admin, staff(role), {...counselor, disabled:1}]) {
        assert.equal(await access(actor, before, {...before, counselorRemarks: 'forged'}), false);
      }
      assert.equal(await access(counselor, before, null, 'delete'), false);
    });
  }
}
test('legacy capitalization and whitespace do not bypass the lock', async () => {
  for (const status of [' COMPLETED ', 'completed', 'DID NOT SHOW UP', 'Did  not show up ']) {
    assert.equal(isFinalReferralStatus(status), true);
    const before = record(status);
    assert.equal(await access(counselor, before, {...before, status: 'Received'}), false);
    assert.equal(await access(counselor, before, {...before, counselorRemarks:'Fictional update'}), true);
  }
  for (const status of ['Received','Contacted',null,undefined]) assert.equal(isFinalReferralStatus(status), false);
});
test('open referral updates and initial staff submissions still work', async () => {
  const before = record('Received');
  assert.equal(await access(counselor,before,{...before,status:'Contacted'}), true);
  for (const role of ['teaching','non_teaching']) assert.equal(await access(staff(role),null,record('Received',role),'create'),true);
});
test('UI locks final dropdown, ignores stale drafts, and retains remarks editing', () => {
  const app = readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  assert.match(app,/const selectedReferralStatusLocked = isFinalReferralStatus\(selectedCounselorReferral\?\.status\)/);
  assert.match(app,/selectedReferralStatusLocked \? normalizedReferralStatus\(selectedCounselorReferral.status\)/);
  assert.match(app,/disabled=\{selectedReferralStatusLocked \|\| referralEditingId !== selectedCounselorReferral.id/);
  assert.match(app,/const nextStatus = statusLocked \? row.status/);
  assert.match(app,/selectedReferralStatusLocked \? "Edit remarks" : "Edit"/);
  assert.match(app,/Final status\. This referral status can no longer be changed\./);
});
