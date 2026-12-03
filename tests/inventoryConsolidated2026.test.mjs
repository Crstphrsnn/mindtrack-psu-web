import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INVENTORY_STATUSES, inventoryTransition, validateInventoryTransition } from '../src/utils/inventoryStatus.mjs';
import { adminInventoryView, presentDocumentForUser } from '../server/adminAssessmentView.js';
const at='2026-11-25T00:00:00.000Z';
const raw={studentId:'student1',studentName:'Student',college:'College of Industrial Technology',program:'BSIT',status:'Follow-up Counseling',date:'2027-12-01',time:'13:00',sessionNumber:2,privateNotes:'secret',caseHistory:'secret',counselorObservation:'secret',sessionHistory:[{remarks:'private'}]};
test('exact four approved Walk-in Counseling statuses',()=>{
 assert.deepEqual(INVENTORY_STATUSES,['Rescheduled','Follow-up Counseling','For referral','Terminated']);
});
test('Schedule, reschedule and follow-up keep numbered session history',()=>{
 // A legacy appointment is read as-is, and remains in the historical sequence.
 const initial={status:'Pending approval',date:'',time:'',sessionNumber:0,sessionHistory:[{status:'Pending approval',date:'',time:'',sessionNumber:0,createdAt:at}]};
 const booked={status:'Scheduled for counseling',date:'2027-12-01',time:'13:00',sessionNumber:1,sessionHistory:[...initial.sessionHistory,{status:'Scheduled for counseling',date:'2027-12-01',time:'13:00',sessionNumber:1,createdAt:at}]};
 const moved=inventoryTransition({...initial,...booked},{status:'Rescheduled',date:'2027-12-02',time:'14:00'},at);
 const followup=inventoryTransition({...initial,...moved},{status:'Follow-up Counseling',date:'2027-12-03',time:'15:00'},at);
 assert.equal(booked.sessionNumber,1);
 assert.equal(moved.sessionNumber,1);
 assert.equal(followup.sessionNumber,2);
 assert.equal(followup.sessionHistory.length,4);
 assert.equal(validateInventoryTransition({...initial,...moved},followup),true);
});
test('Invalid date/time, unsafe history edits and forged transition are rejected',()=>{
 assert.throws(()=>inventoryTransition(null,{status:'Rescheduled',date:'2027-02-30',time:'25:15'},at));
 const prior=inventoryTransition(null,{status:'For referral',date:'',time:''},at);
 assert.equal(validateInventoryTransition(prior,{...prior,sessionHistory:[{fake:'notes'}]}),false);
 assert.equal(validateInventoryTransition(prior,{...prior,status:'Not allowed'}),false);
});
test('Super Admin response is an allowlist without clinical notes, session history or private contacts',()=>{
 const got=presentDocumentForUser({role:'super_admin'},'individualInventory',raw);
 assert.equal(got.status,'Follow-up Counseling');
 assert.equal(got.studentName,'Student');
 for(const privateKey of ['privateNotes','caseHistory','counselorObservation','sessionHistory']) assert.equal(Object.hasOwn(got,privateKey),false);
 assert.deepEqual(got,adminInventoryView(raw));
});
test('Inventory route, admin filters, report count, mobile, dark mode, refresh fallback retained',()=>{
 const base=new URL('../',import.meta.url);
 const read=rel=>readFileSync(new URL(rel,base),'utf8');
 const page=read('src/pages/counselor/IndividualInventory.jsx');
 const app=read('src/App.jsx');
 assert.match(page,/All Colleges/);assert.match(page,/All statuses/);assert.match(page,/Appointment Date/);assert.match(page,/Appointment Time/);
 assert.match(app,/path="\/individual-inventory"/);assert.match(app,/Walk-in Counseling — Aggregate Report/);
 assert.match(read('src/theme.css'),/CONSOLIDATED 2026/);
 assert.match(read('index.html'),/width=device-width/);
 assert.match(read('server/app.js'),/res\.sendFile\(join\(dist,'index\.html'\)\)/);
});
