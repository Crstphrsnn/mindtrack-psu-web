import test from 'node:test';
import assert from 'node:assert/strict';
import { planStatusNotifications } from '../server/statusNotificationPlan.js';
const actor={ id: 'counselor-1', role:'counselor' };
const data=(c,id,b,a)=>({before:new Map([[`${c}/${id}`,{data:b}]]),after:new Map([[`${c}/${id}`,a]]),keys:[`${c}/${id}`]});
const plan=(input,who=actor)=>planStatusNotifications(who,input.before,input.after,input.keys);
test('notifies student when counselor changes consultation status',()=>{
 const input=data('consultations','consult-1',{ownerId:'student-1',status:'Pending approval'},{ownerId:'student-1',status:'Scheduled for counseling'});
 const result=plan(input);assert.equal(result.length,1);assert.equal(result[0].ownerId,'student-1');assert.equal(result[0].targetPath,'/consultations');
});
test('notifies student for counselor assessment final status',()=>{
 const input=data('assessments','assess-1',{ownerId:'student-1',status:'For review',reviewed:false},{ownerId:'student-1',status:'Counseling can be availed voluntarily',reviewed:true});
 const result=plan(input);assert.equal(result.length,1);assert.equal(result[0].sourceType,'assessment');assert.equal(result[0].targetPath,'/monitoring');
});
test('notifies when counselor changes latest session status',()=>{
 const input=data('counselingSessions','session-1',{ownerId:'student-1',consultationId:'consult-1',status:'Scheduled'},{ownerId:'student-1',consultationId:'consult-1',status:'Terminated'});
 assert.equal(plan(input)[0].sourceId,'consult-1');
});
test('notifies when only appointment date changes',()=>{
 const input=data('consultations','case',{ownerId:'student-1',status:'Scheduled',date:'2026-11-23'},{ownerId:'student-1',status:'Scheduled',date:'2026-11-24'});
 assert.match(plan(input)[0].message,/schedule has changed/);
});
test('does not notify on unchanged status or remarks edits',()=>{
 const input=data('consultations','case',{ownerId:'student-1',status:'Scheduled',counselorRemarks:'old'},{ownerId:'student-1',status:'Scheduled',counselorRemarks:'new'});
 assert.deepEqual(plan(input),[]);
});
test('does not notify on new document creation',()=>{
 const input=data('assessments','a',null,{ownerId:'student-1',status:'For review'});
 assert.deepEqual(plan(input),[]);
});
test('non-counselor cannot trigger automatic notifications',()=>{
 const input=data('assessments','a',{ownerId:'student-1',status:'For review'},{ownerId:'student-1',status:'Approved'});
 assert.deepEqual(plan(input,{id:'student-1',role:'student'}),[]);
});
test('never copies confidential remarks or notes into notification',()=>{
 const input=data('assessments','a',{ownerId:'student-1',status:'For review'},{ownerId:'student-1',status:'Concluded',counselorRemarks:'CONFIDENTIAL REMARKS',privateNotes:'SECRET'});
 const result=JSON.stringify(plan(input)); assert.doesNotMatch(result,/CONFIDENTIAL|SECRET/);
});
test('deduplicates status changes for same consultation in a single batch',()=>{
 const first='consultations/c';const second='counselingSessions/s';
 const before=new Map([[first,{data:{ownerId:'s',status:'Pending'}}],[second,{data:{ownerId:'s',consultationId:'c',status:'Scheduled'}}]]);
 const after=new Map([[first,{ownerId:'s',status:'Follow-up Counseling'}],[second,{ownerId:'s',consultationId:'c',status:'Terminated'}]]);
 assert.equal(planStatusNotifications(actor,before,after,[first,second]).length,1);
});
