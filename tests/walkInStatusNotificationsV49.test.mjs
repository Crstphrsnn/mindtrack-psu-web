import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planStatusNotifications } from '../server/statusNotificationPlan.js';
import { persistStatusNotifications } from '../server/statusNotifications.js';
import { INVENTORY_STATUSES, inventoryTransition } from '../src/utils/inventoryStatus.mjs';
import { permitted } from '../server/security.js';
import { resolveWalkInNotificationTarget } from '../src/utils/walkInNotificationV49.mjs';

const actor = {id:'counselor-1',role:'counselor',approval_status:'Approved',disabled:0,email_verified_at:'verified'};
const original = {studentId:'student-1',createdById:'former-counselor',studentName:'Sample Student',status:'For referral',date:'',time:'',sessionHistory:[],sessionNumber:0};
const key = 'individualInventory/record-1';
const batch = (before,after) => [new Map([[key,before ? {data:before,version:1} : null]]),new Map([[key,after]]),[key]];
const plan = (before,after,who=actor) => planStatusNotifications(who,...batch(before,after));
const at = '2026-11-29T00:00:00.000Z';
const transition = (before,status,date='2027-01-10',time='10:00') => ({...before,...inventoryTransition(before,{status,date,time},at)});
const fake = ({account=true,assigned=actor.id,role='student',failEmail=false}={}) => {
  const saved=[],queued=[],queries=[];
  const conn={execute:async(sql,args)=>{queries.push({sql,args});return [account?[{id:args[0]}]:[]];}};
  const deps={row:async(_conn,collection,id)=>collection==='profiles'?{data:id===actor.id?{name:'Sample counselor'}:{role,assignedCounselorId:assigned}}:null,
    saveDoc:async(_conn,collection,id,data)=>saved.push({collection,id,data}),
    queueNotificationEmail:async(_conn,id,ownerId)=>{if(failEmail) throw Error('outbox write failed');queued.push({id,ownerId});}};
  return {conn,deps,saved,queued,queries};
};
for(const status of INVENTORY_STATUSES){
  test(`linked walk-in status ${status} generates one notice for the student`,()=>{
    const before={...original,status:status==='For referral'?'Rescheduled':'For referral'};
    const result=plan(before,transition(before,status));
    assert.equal(result.length,1);assert.equal(result[0].ownerId,'student-1');assert.equal(result[0].sourceType,'walkin');
    assert.equal(result[0].sourceId,'record-1');assert.equal(result[0].targetPath,status==='Terminated'?'/history':'/consultations');
    assert.ok(result[0].message.includes(status));
  });
}
test('appointment date or time change notifies even without a status change',()=>{
  const before=transition(original,'Follow-up Counseling');
  for(const after of [transition(before,before.status,'2027-01-11'),transition(before,before.status,before.date,'11:30')]){
    assert.match(plan(before,after)[0].message,/schedule has changed/);
  }
});
test('unchanged save, notes-only edit and retry do not notify',()=>{
  const before=transition(original,'Rescheduled');
  assert.deepEqual(plan(before,{...before,sessionSummary:'private',updatedAt:'new'}),[]);
  const after=transition(before,'Terminated');assert.equal(plan(before,after).length,1);assert.deepEqual(plan(after,after),[]);
});
test('unlinked, identity-changing, create, delete and invalid-status changes are not notified',()=>{
  for(const [before,after] of [[{...original,studentId:''},{...original,studentId:'',status:'Terminated'}],[original,{...original,studentId:'student-2',status:'Terminated'}],[null,{...original,status:'Terminated'}],[original,null],[original,{...original,status:'not-a-status'}]]) assert.deepEqual(plan(before,after),[]);
});
test('only counselor may generate walk-in status notification; not admin, student or staff',()=>{
  for(const role of ['student','super_admin','teaching','non_teaching']) assert.deepEqual(plan(original,transition(original,'Terminated'),{...actor,role}),[]);
});
test('recipient uses immutable studentId, not ownerId, email, name, or confidential notes',()=>{
  const result=plan(original,{...transition(original,'Terminated'),ownerId:'wrong-user',studentEmail:'private@example.invalid',caseHistory:'SECRET_HISTORY',counselorObservation:'SECRET_OBSERVATION',recommendations:'SECRET_RECOMMENDATION'});
  assert.equal(result[0].ownerId,'student-1');assert.doesNotMatch(JSON.stringify(result),/SECRET|private@example|wrong-user|Sample Student/);
});
test('duplicate keys in one batch yield one walk-in notice; separate records each notify',()=>{
  const [before,after]=batch(original,transition(original,'Terminated'));
  const second='individualInventory/record-2';before.set(second,{data:original});after.set(second,transition(original,'Terminated'));
  assert.equal(planStatusNotifications(actor,before,after,[key,key,second]).length,2);
});
test('actual shared persistence writes unread notification and queues existing email outbox',async()=>{
  const {conn,deps,saved,queued,queries}=fake();
  assert.equal(await persistStatusNotifications(conn,actor,...batch(original,transition(original,'Terminated')),deps),1);
  assert.equal(saved.length,1);assert.equal(saved[0].collection,'notifications');assert.equal(saved[0].data.ownerId,'student-1');assert.equal(saved[0].data.read,false);assert.equal(saved[0].data.cleared,false);
  assert.deepEqual(queued,[{id:saved[0].id,ownerId:'student-1'}]);assert.match(queries[0].sql,/role='student'.*approval_status='Approved'.*disabled=0.*email_verified_at IS NOT NULL/);
});
test('missing/ineligible account, non-student profile and former counselor do not receive notices',async()=>{
  for(const options of [{account:false},{role:'teaching'},{assigned:'another-counselor'}]){
    const {conn,deps,saved,queued}=fake(options);
    assert.equal(await persistStatusNotifications(conn,actor,...batch(original,transition(original,'Terminated')),deps),0);assert.deepEqual(saved,[]);assert.deepEqual(queued,[]);
  }
});
test('failure to queue email job propagates to transaction instead of reporting false success',async()=>{
  const {conn,deps}=fake({failEmail:true});await assert.rejects(persistStatusNotifications(conn,actor,...batch(original,transition(original,'Terminated')),deps),/outbox write failed/);
});
test('existing authorization allows current assigned counselor after transfer and denies former counselor or relink',async()=>{
  const after=transition(original,'Terminated');
  const args={conn:{},user:actor,collection:'individualInventory',id:'record-1',action:'update',before:original,after,lookup:async()=>({data:{role:'student',assignedCounselorId:actor.id}})};
  assert.equal(await permitted(args),true);
  assert.equal(await permitted({...args,user:{...actor,id:'former-counselor'}}),false);
  assert.equal(await permitted({...args,after:{...after,studentId:'student-2'}}),false);
});
test('notification click follows current active or terminated record and falls back safely',async()=>{
  const notice={sourceId:'record-1',targetPath:'/consultations'};
  assert.equal(await resolveWalkInNotificationTarget(notice,async()=>({records:[{id:'record-1',status:'Terminated'}]})),'/history');
  assert.equal(await resolveWalkInNotificationTarget({...notice,targetPath:'/history'},async()=>({records:[{id:'record-1',status:'Rescheduled'}]})),'/consultations');
  assert.equal(await resolveWalkInNotificationTarget({...notice,targetPath:'/history'},async()=>{throw Error('offline');}),'/history');
  assert.equal(await resolveWalkInNotificationTarget({...notice,targetPath:'https://example.invalid'},async()=>({records:[]})),'/consultations');
});
test('existing commit transaction and student notification route integrate the fix',()=>{
  const app=readFileSync(new URL('../server/app.js',import.meta.url),'utf8');
  const handler=app.slice(app.indexOf("app.post('/api/docs/commit'"));
  assert.match(handler,/await transaction\(async conn=>\{/);assert.match(handler,/await persistStatusNotifications\(conn,req\.user,beforeMap,afterMap,sorted\)/);
  const ui=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  assert.match(ui,/user\.role === "student" && row\.sourceType === "walkin"/);assert.match(ui,/resolveWalkInNotificationTarget\(row, \(\) => api\("\/student\/walkin\/sync"/);assert.match(ui,/navigate\(target, \{ state: \{ fromNotification: true \} \}\)/);
});
