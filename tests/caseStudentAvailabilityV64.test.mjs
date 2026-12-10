import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readCaseStudentAvailability } from '../server/caseStudentAvailability.mjs';
import { permitted } from '../server/security.js';
import { isStudentVacantAt } from '../src/utils/studentAvailability.mjs';

const user = { id: 'preferred', role: 'counselor', approval_status: 'Approved', email_verified_at: 'verified', disabled: 0 };
function fixture({ assigned = 'preferred', status = 'Scheduled for counseling', slots = [{ weekday: 4, time_slot: '9:00 AM' }], missing = false } = {}) {
  const calls = [];
  const lookup = async (collection,id) => {
    calls.push(`${collection}/${id}`);
    if (collection === 'consultations' && id === 'case') return { data: { ownerId: 'student', assignedCounselorId: assigned, status, previousCounselorIds: ['former'] } };
    if (collection === 'profiles' && id === 'student') return { data: { role: 'student', assignedCounselorId: 'profile-counselor' } };
    if (collection === 'studentVacantSlots' && id === 'student' && !missing) return { data: { slots, privateField: 'not returned' } };
    return null;
  };
  return { lookup, calls };
}
const run = (lookup, actor = user, consultationId = 'case') => readCaseStudentAvailability({user: actor, consultationId, lookup});
test('preferred case counselor can read only normalized slots, without profile access', async () => {
  const {lookup,calls} = fixture({slots:[{weekday:4,time_slot:'9:00 AM'},{weekday:4,time_slot:'9:00 AM'},{weekday:6,time_slot:'9:00 AM'}]});
  const result = await run(lookup);
  assert.deepEqual(result,[{weekday:4,time_slot:'9:00 AM'}]);
  assert.deepEqual(calls,['consultations/case','studentVacantSlots/student']);
  assert.equal(isStudentVacantAt(result,'2026-12-10','9:00 AM'),true);
  assert.equal(isStudentVacantAt(result,'2026-12-10','10:00 AM'),false);
  assert.equal(await permitted({user,collection:'studentVacantSlots',id:'student',action:'read',before:{slots:result},lookup}),false);
});
test('profile counselor, previous counselor and unrelated counselor cannot read this case availability', async () => {
  for (const id of ['profile-counselor','former','unrelated']) {
    const {lookup,calls}=fixture();
    await assert.rejects(run(lookup,{...user,id}),{status:403});
    assert.deepEqual(calls,['consultations/case']);
  }
});
test('no slots saved returns empty only for authorized case counselor', async () => {
  const {lookup}=fixture({missing:true});
  assert.deepEqual(await run(lookup),[]);
  await assert.rejects(run(lookup,{...user,id:'unrelated'}),{status:403});
});
test('rejects disabled, pending, unverified, anonymous, student and admin callers', async () => {
  for (const actor of [null,{...user,disabled:1},{...user,approval_status:'Pending approval'},{...user,email_verified_at:null},{...user,role:'student'},{...user,role:'super_admin'}]) {
    const {lookup,calls}=fixture();
    await assert.rejects(run(lookup,actor),{status:403});
    assert.deepEqual(calls,[]);
  }
});
test('missing, reassigned and closed cases do not expose availability', async () => {
  for (const options of [{assigned:'new-counselor'},{status:'Terminated'},{status:'Cancelled'}]) {
    const {lookup,calls}=fixture(options);
    await assert.rejects(run(lookup),{status:403});
    assert.deepEqual(calls,['consultations/case']);
  }
  const {lookup,calls}=fixture();
  await assert.rejects(run(lookup,user,'missing'),{status:403});
  assert.deepEqual(calls,['consultations/missing']);
});
test('both scheduling flows and save-time rechecks use case-specific API; generic permissions remain intact', () => {
  const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const app=read('src/App.jsx');
  assert.equal((app.match(/getCounselingStudentVacantSlots\(selected\.id\)/g)||[]).length,4);
  assert.doesNotMatch(app,/getStudentVacantSlots\(selected\.ownerId\)/);
  assert.match(app,/disabled=\{requestIsReadOnly\(selected\) \|\| studentVacantLoading \|\| Boolean\(studentVacantError\)\}/);
  assert.match(read('server/app.js'),/app\.get\('\/api\/counseling\/:id\/student-availability', requireSession/);
  assert.match(read('src/services/studentAvailabilityService.js'),/encodeURIComponent\(consultationId\)/);
});
