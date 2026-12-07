import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {walkInSessions, changeWalkInEditor, WALK_IN_NOTE_FIELDS} from '../src/utils/walkInSessionsV57.mjs';
import {inventoryTransition,validateInventoryTransition} from '../src/utils/inventoryStatus.mjs';
import {captureWalkInSessionDocumentation} from '../server/walkInSessionDocumentationV55.mjs';
import {permitted} from '../server/security.js';
import {studentWalkInPreviewV19} from '../server/walkInAutoLinkV19.mjs';
import {presentDocumentForUser} from '../server/adminAssessmentView.js';
const at=new Date().toISOString();
const date=new Date(Date.now()+86400000*3).toISOString().slice(0,10);
const base={studentId:'',createdById:'c',studentName:'Sample Student'};
const advance=(before,status,time,notes={})=>{
 const after={...base,...before,...inventoryTransition(before,{status,date:time?date:'',time:time||''},at),...notes};
 return {...after,sessionDocumentation:captureWalkInSessionDocumentation(before,after,'c')};
};
const first=advance(null,'Follow-up Counseling','10:00',{counselorRemarks:'first remark',caseHistory:'first private note'});
const second=advance(first,'Follow-up Counseling','11:00',{counselorRemarks:'second remark',caseHistory:'second private note'});
const third=advance(second,'Follow-up Counseling','12:00',{counselorRemarks:'third remark',caseHistory:'third private note'});
const closed=advance(third,'Terminated','',{counselorRemarks:'final remark',caseHistory:'final private note'});
const check=(before,after)=>permitted({user:{id:'c',role:'counselor',approval_status:'Approved',email_verified_at:at},collection:'individualInventory',id:'i',action:'update',before,after,lookup:async()=>null});

test('three visits display 1, 1.1, 1.2 and retain independent documentation',()=>{
 const groups=walkInSessions(third);
 assert.deepEqual(groups.map(g=>g.label),['1','1.1','1.2']);
 assert.deepEqual(groups.map(g=>g.documentation.counselorRemarks),['first remark','second remark','third remark']);
 assert.deepEqual(groups.map(g=>g.documentation.caseHistory),['first private note','second private note','third private note']);
 assert.deepEqual(groups.map(g=>g.readOnly),[true,true,false]);
 assert.equal(third.sessionNumber,3);
});
test('reschedule is not another visit and termination preserves final appointment and locks all sessions',()=>{
 const moved=advance(second,'Rescheduled','11:30',{caseHistory:'updated second'});
 assert.deepEqual(walkInSessions(moved).map(g=>g.label),['1','1.1']);
 assert.equal(walkInSessions(moved)[1].documentation.caseHistory,'updated second');
 const sessions=walkInSessions(closed);
 assert.deepEqual(sessions.map(g=>g.label),['1','1.1','1.2']);
 assert.ok(sessions.every(g=>g.readOnly));
 assert.equal(sessions.at(-1).status,'Terminated');
 assert.equal(sessions.at(-1).time,'12:00');
 assert.equal(sessions.at(-1).documentation.counselorRemarks,'final remark');
});
test('server allows final documentation on termination but rejects later changes to status, notes and history',async()=>{
 const {sessionDocumentation:ignored,...closing}=closed;
 assert.equal(await check(third,{...closing,sessionDocumentation:third.sessionDocumentation}),true);
 for(const key of WALK_IN_NOTE_FIELDS) assert.equal(await check(closed,{...closed,[key]:'tampered'}),false,key);
 assert.equal(await check(closed,{...closed,status:'For referral'}),false);
 assert.equal(await check(closed,{...closed,sessionHistory:closed.sessionHistory.slice(0,-1)}),false);
 assert.equal(await check(closed,{...closed,sessionDocumentation:{}}),false);
 assert.throws(()=>inventoryTransition(closed,{status:'Follow-up Counseling',date,time:'13:00'},at),/read-only/);
});
test('identity corrections remain possible without changing terminated documentation',async()=>{
 const after={...closed,studentNumber:'2026-001',updatedAt:at};
 assert.equal(await check(closed,after),true);
 assert.deepEqual(captureWalkInSessionDocumentation(closed,after,'c'),closed.sessionDocumentation);
});
test('legacy missing historical notes are not attributed from another session; known current legacy case is preserved',()=>{
 const legacy={...second,sessionDocumentation:undefined};
 assert.equal(walkInSessions(legacy)[0].documentation,null);
 assert.equal(walkInSessions(legacy)[1].documentation,legacy);
 const old={...base,status:'For referral',sessionNumber:0,sessionHistory:[],caseHistory:'known old note'};
 const next=advance(old,'Follow-up Counseling','14:00',{caseHistory:'new note'});
 assert.equal(validateInventoryTransition(old,next),true);
 assert.deepEqual(walkInSessions(next).map(g=>[g.label,g.documentation.caseHistory]),[['1','known old note'],['1.1','new note']]);
});
test('new follow-up drafts start blank and restore previous draft on reverting the date',()=>{
 const draft=changeWalkInEditor(first,first,{time:'11:00'});
 assert.equal(draft.caseHistory,'');assert.equal(draft.counselorRemarks,'');
 const updated=changeWalkInEditor(first,{...draft,caseHistory:'new'}, {time:'12:00'});
 assert.equal(updated.caseHistory,'new');
 assert.equal(changeWalkInEditor(first,updated,{time:'10:00'}).caseHistory,'first private note');
});
test('private fields stay private and forged history fields are refused',async()=>{
 assert.doesNotMatch(JSON.stringify(studentWalkInPreviewV19(closed,'i')),/private note/);
 assert.doesNotMatch(JSON.stringify(presentDocumentForUser({role:'super_admin'},'individualInventory',closed)),/private note|sessionDocumentation/);
 const malicious={...inventoryTransition(first,{status:'Follow-up Counseling',date,time:'14:00'},at)};
 malicious.sessionHistory.at(-1).caseHistory='injected';
 assert.equal(validateInventoryTransition(first,malicious),false);
});
test('walk-in editor applies read-only fields and shared numbering',()=>{
 const ui=readFileSync(new URL('../src/pages/counselor/IndividualInventory.jsx',import.meta.url),'utf8');
 assert.match(ui,/walkInSessions\(selected\)\.map/);
 assert.match(ui,/readOnly=\{clinicalLocked\}/);
 assert.match(ui,/disabled=\{clinicalLocked\}/);
 assert.match(ui,/item\.readOnly/);
});
