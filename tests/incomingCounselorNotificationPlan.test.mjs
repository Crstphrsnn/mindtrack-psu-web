import test from 'node:test';
import assert from 'node:assert/strict';
import { planIncomingCounselorNotifications as plan } from '../server/incomingNotificationPlan.js';
const student = { id: 'student-id', role: 'student' };
const teaching = { id: 'staff-id', role: 'teaching' };
function maps(collection, before, after) {
  const key = `${collection}/doc-1`;
  return {keys:[key], beforeMap:new Map([[key,before]]), afterMap:new Map([[key,after]])};
}
test('new student assessment creates counselor inbox event', ()=>{
  const m=maps('assessments',null,{ownerId:student.id,assignedCounselorId:'counselor-id'});
  const rows=plan(student,m.beforeMap,m.afterMap,m.keys);
  assert.equal(rows.length,1); assert.equal(rows[0].targetPath,'/cases'); assert.equal(rows[0].sourceType,'assessment');
});
test('new student counseling request creates counselor inbox event', ()=>{
  const m=maps('consultations',null,{ownerId:student.id,assignedCounselorId:'counselor-id'});
  assert.equal(plan(student,m.beforeMap,m.afterMap,m.keys)[0].targetPath,'/counseling-requests');
});
test('new teaching referral uses selected college/office and referral destination', ()=>{
  const m=maps('referrals',null,{ownerId:teaching.id,assignedCounselorId:'counselor-id',department:'College of Teacher Education'});
  const row=plan(teaching,m.beforeMap,m.afterMap,m.keys)[0];
  assert.equal(row.department,'College of Teacher Education');assert.equal(row.targetPath,'/referrals');
});
test('non-teaching referrer supported',()=>{
  const m=maps('referrals',null,{ownerId:'nt-id',assignedCounselorId:'c-id',department:'CCS'});
  assert.equal(plan({id:'nt-id',role:'non_teaching'},m.beforeMap,m.afterMap,m.keys).length,1);
});
test('updates do not repeat new-submission notifications',()=>{
  const obj={ownerId:student.id,assignedCounselorId:'c-id'};
  const m=maps('assessments',{data:obj},{...obj,status:'Reviewed'});
  assert.deepEqual(plan(student,m.beforeMap,m.afterMap,m.keys),[]);
});
test('client cannot create recipient notification for other user',()=>{
  const m=maps('consultations',null,{ownerId:'someone-else',assignedCounselorId:'c-id'});
  assert.deepEqual(plan(student,m.beforeMap,m.afterMap,m.keys),[]);
});
test('counselor cannot pretend to be the student or referrer',()=>{
  const m=maps('assessments',null,{ownerId:'c-id',assignedCounselorId:'another'});
  assert.deepEqual(plan({id:'c-id',role:'counselor'},m.beforeMap,m.afterMap,m.keys),[]);
});
test('no assigned counselor skips unrouteable event',()=>{
  const m=maps('assessments',null,{ownerId:student.id});
  assert.deepEqual(plan(student,m.beforeMap,m.afterMap,m.keys),[]);
});
test('only new final document state creates one event',()=>{
  const m=maps('referrals',null,null);
  assert.deepEqual(plan(teaching,m.beforeMap,m.afterMap,m.keys),[]);
});
