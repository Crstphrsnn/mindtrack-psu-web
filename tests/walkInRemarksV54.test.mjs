import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {permitted} from '../server/security.js';
import {inventoryTransition} from '../src/utils/inventoryStatus.mjs';
import {planStatusNotifications} from '../server/statusNotificationPlan.js';
import {persistStatusNotifications} from '../server/statusNotifications.js';
import {studentWalkInPreviewV19} from '../server/walkInAutoLinkV19.mjs';
import {presentDocumentForUser} from '../server/adminAssessmentView.js';
import {safeWalkInPreview} from '../server/walkInIdentity.mjs';
const actor={id:'c1',role:'counselor',approval_status:'Approved',email_verified_at:'verified',disabled:0};
const base={studentId:'s1',createdById:'c1',studentName:'Sample Student',...inventoryTransition(null,{status:'For referral'})};
const key='individualInventory/i1';
const batch=(before,after)=>[new Map([[key,before?{data:before}:null]]),new Map([[key,after]]),[key]];
const plan=(before,after,who=actor)=>planStatusNotifications(who,...batch(before,after));
const allow=(action,before,after,user=actor,assigned='c1')=>permitted({user,collection:'individualInventory',id:'i1',action,before,after,lookup:async()=>({data:{role:'student',assignedCounselorId:assigned}})});
const posted={...base,counselorRemarks:'Please review the next appointment.'};
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('linked entry can be created with optional student-facing remarks',async()=>{
  assert.equal(await allow('create',null,posted),true);
  assert.equal(await allow('create',null,base),true);
  assert.equal(plan(null,posted).length,1);
  assert.deepEqual(plan(null,base),[]);
});
test('remarks-only edits preserve lifecycle and notify the linked student',async()=>{
  assert.equal(await allow('update',base,posted),true);
  assert.deepEqual(posted.sessionHistory,base.sessionHistory);
  assert.equal(posted.status,base.status);
  const [notice]=plan(base,posted);
  assert.equal(notice.ownerId,'s1');assert.equal(notice.sourceId,'i1');assert.equal(notice.targetPath,'/consultations');
  assert.match(notice.message,/posted or updated remarks/);
  assert.doesNotMatch(JSON.stringify(notice),/Please review/);
});
test('edited and cleared remarks notify once; whitespace/no change/private notes do not',()=>{
  assert.equal(plan(posted,{...posted,counselorRemarks:'New instructions'}).length,1);
  assert.match(plan(posted,{...posted,counselorRemarks:''})[0].message,/cleared/);
  for(const after of [posted,{...posted,counselorRemarks:'  '+posted.counselorRemarks+'  '},{...posted,caseHistory:'private',sessionSummary:'private'}]) assert.deepEqual(plan(posted,after),[]);
});
test('simultaneous status and remarks changes produce one combined notice and correct history route',()=>{
  const after={...posted,...inventoryTransition(base,{status:'Terminated'})};
  const notices=plan(base,after);assert.equal(notices.length,1);assert.match(notices[0].message,/Terminated/);assert.match(notices[0].message,/remarks/);assert.equal(notices[0].targetPath,'/history');
  assert.equal(plan(after,{...after,counselorRemarks:'Updated'})[0].targetPath,'/history');
});
test('unlinked/manual entries and attempted reassignment do not generate remarks notices',async()=>{
  const manual={...posted,studentId:''};assert.equal(await allow('create',null,manual),true);
  assert.deepEqual(plan(null,manual),[]);assert.deepEqual(plan({...base,studentId:''},manual),[]);
  assert.deepEqual(plan(base,{...posted,studentId:'s2'}),[]);assert.equal(await allow('update',base,{...posted,studentId:'s2'}),false);
});
test('remarks type and length validated in both create and edit',async()=>{
  for(const invalid of [null,123,{},[], 'x'.repeat(5001)]) {
    assert.equal(await allow('create',null,{...posted,counselorRemarks:invalid}),false);
    assert.equal(await allow('update',base,{...posted,counselorRemarks:invalid}),false);
  }
  assert.equal(await allow('update',base,{...posted,counselorRemarks:'x'.repeat(5000)}),true);
});
test('only assigned counselor can save linked remarks; former counselor and other roles denied',async()=>{
  assert.equal(await allow('update',base,posted,actor,'c2'),false);
  for(const role of ['student','teaching','non_teaching','super_admin']) {
    const user={...actor,role};assert.equal(await allow('update',base,posted,user),false);assert.deepEqual(plan(base,posted,user),[]);
  }
  assert.equal(await allow('update',base,posted,{...actor,id:'c2'},'c2'),true);
});
test('student receives only explicit remarks, not private documentation or personal contact fields',()=>{
  const sensitive={...posted,caseHistory:'SECRET',sessionSummary:'SECRET',counselorObservation:'SECRET',recommendations:'SECRET',address:'SECRET',emergencyContact:'SECRET',sessionHistory:[{status:'For referral',caseHistory:'SECRET',counselorRemarks:'SECRET'}]};
  const view=studentWalkInPreviewV19(sensitive,'i1');assert.equal(view.counselorRemarks,posted.counselorRemarks);assert.doesNotMatch(JSON.stringify(view),/SECRET/);
  assert.equal(studentWalkInPreviewV19(base,'i1').counselorRemarks,'');assert.equal(studentWalkInPreviewV19({...base,counselorRemarks:{secret:'SECRET'}},'i1').counselorRemarks,'');
  assert.equal(Object.hasOwn(presentDocumentForUser({role:'super_admin'},'individualInventory',sensitive),'counselorRemarks'),false);
  assert.equal(Object.hasOwn(safeWalkInPreview(sensitive,'i1'),'counselorRemarks'),false);
});
test('student cannot bypass the safe preview using direct inventory reads',async()=>{
  for(const id of ['s1','s2'])assert.equal(await allow('read',posted,null,{...actor,id,role:'student'}),false);
});
test('persistence saves unread remarks notice and queues generic email only for verified assigned recipient',async()=>{
  for(const valid of [true,false]){
    const saved=[],queued=[];
    const conn={execute:async()=>[valid?[{id:'s1'}]:[]]};
    const deps={row:async(_c,_collection,id)=>({data:id==='s1'?{role:'student',assignedCounselorId:'c1'}:{name:'Counselor'}}),saveDoc:async(_c,collection,id,data)=>saved.push({collection,id,data}),queueNotificationEmail:async(_c,id,owner)=>queued.push({id,owner})};
    assert.equal(await persistStatusNotifications(conn,actor,...batch(base,posted),deps),valid?1:0);
    assert.equal(saved.length,valid?1:0);assert.equal(queued.length,saved.length);
    if(valid){assert.equal(saved[0].data.ownerId,'s1');assert.equal(saved[0].data.read,false);assert.doesNotMatch(JSON.stringify(saved),/Please review/);assert.equal(queued[0].owner,'s1');}
  }
});
test('form position, save payload and shared active/history renderer integrate the field',()=>{
  const ui=read('src/pages/counselor/IndividualInventory.jsx');
  const start=ui.indexOf('<h3>Counseling Status · Session');const remarks=ui.indexOf('className="inventory-student-remarks"');const notes=ui.indexOf('<h3>Counseling Documentation</h3>');
  assert.ok(start>=0&&start<remarks&&remarks<notes);assert.match(ui,/set\('counselorRemarks',e.target.value\)/);assert.match(ui,/selected\.counselorRemarks/);
  const service=read('src/services/individualInventoryService.js');assert.match(service,/INVENTORY_TEXT_FIELDS = \[[\s\S]*'counselorRemarks'/);assert.match(service,/\.\.\.prepareInventory\(form\)/);assert.match(service,/tx\.update\(ref, \{ \.\.\.mutable/);
  const student=read('src/components/StudentWalkInRecordsV19.jsx');assert.match(student,/record\.counselorRemarks/);const app=read('src/App.jsx');assert.match(app,/StudentWalkInRecordsV19 state=\{walkInV19\} mode="active"/);assert.match(app,/StudentWalkInRecordsV19 state=\{walkInV19\} mode="history"/);
});
