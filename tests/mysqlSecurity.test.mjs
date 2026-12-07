import test from 'node:test';
import assert from 'node:assert/strict';
import { permitted } from '../server/security.js';
const now = new Date();
const admin = {id:'admin',role:'super_admin',approval_status:'Approved',email_verified_at:now,disabled:0};
const counselor = {id:'counselor',role:'counselor',approval_status:'Approved',email_verified_at:now,disabled:0};
const pending = {...counselor,approval_status:'Pending approval'};
const student = {id:'student',role:'student',approval_status:'Approved',email_verified_at:now,disabled:0};
const docs={
  'profiles/student':{role:'student',ownerId:'student',assignedCounselorId:'counselor'},
  'profiles/counselor':{role:'counselor',department:'College A'},
  'consultations/case':{ownerId:'student',assignedCounselorId:'counselor',department:'College A'},
};
const lookup=async (c,id)=>docs[`${c}/${id}`]?{data:docs[`${c}/${id}`]}:null;
const allowed=(u,c,id,action,before,after)=>permitted({user:u,collection:c,id,action,before,after,lookup});
test('pending counselor cannot read assigned student records',async()=>{
  assert.equal(await allowed(pending,'assessments','a','read',{ownerId:'student'},null),false);
  assert.equal(await allowed(pending,'counselorDirectory','counselor','create',null,{active:true}),false);
});
test('approved counselor may read assigned cases, not arbitrary student cases',async()=>{
  assert.equal(await allowed(counselor,'assessments','a','read',{ownerId:'student'},null),true);
  assert.equal(await allowed(counselor,'assessments','b','read',{ownerId:'other'},null),false);
});
test('student cannot write new counselor record',async()=>{
  assert.equal(await allowed(student,'counselorDirectory','student','create',null,{active:true}),false);
});
test('admin cannot use generic writes to bypass account approval status',async()=>{
  assert.equal(await allowed(admin,'profiles','student','update',{role:'student',email:'s@psu.edu.ph',approvalStatus:'Pending approval'},{role:'student',email:'s@psu.edu.ph',approvalStatus:'Approved'}),false);
});
test('student cannot edit confidential counselor assessment review fields',async()=>{
  assert.equal(await allowed(student,'assessments','a','update',{ownerId:'student',status:'For review'},{ownerId:'student',status:'Approved'}),false);
});
