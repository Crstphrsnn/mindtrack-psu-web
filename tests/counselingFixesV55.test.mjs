import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {replaceDemoCounselorV55,isSeededDemoCounselor} from '../server/demoCounselorReplacementV55.mjs';
import {captureWalkInSessionDocumentation} from '../server/walkInSessionDocumentationV55.mjs';
import {profileCounselingSchedule} from '../src/utils/profileCounselingScheduleV55.mjs';
import {permitted} from '../server/security.js';
import {presentDocumentForUser} from '../server/adminAssessmentView.js';
import {studentWalkInPreviewV19} from '../server/walkInAutoLinkV19.mjs';
const department='College of Computing Sciences';
const old={id:'demo',role:'counselor',email:'counselor@mindtrack.test',approval_status:'Approved',email_verified_at:'yes'};
const profile={role:'counselor',name:'MindTrack Demo Counselor',email:old.email,userNumber:'DEMO-COUNSELOR-001',department};
const next={id:'real',email:'real@psu.edu.ph',role:'counselor',email_verified_at:'yes'};
const realProfile={name:'Real Counselor',department};
const make=({actual=old,oldProfile=profile,extra=[]}={})=>{
 const docs=new Map([['profiles/demo',oldProfile],['counselorDirectory/demo',{counselorId:'demo',email:actual.email,department,active:true}],['profiles/s',{assignedCounselorId:'demo',role:'student',name:'Fictional student'}],['consultations/c',{ownerId:'s',assignedCounselorId:'demo',status:'Scheduled for counseling',lastSessionNumber:2}],['counselingSessions/old',{ownerId:'s',consultationId:'c',counselorId:'demo',sessionNumber:1,status:'Follow-up Counseling'}],['counselingSessions/new',{ownerId:'s',consultationId:'c',counselorId:'demo',sessionNumber:2,status:'Scheduled'}],['counselingScheduleSlots/demo__2027-01-01__10:00',{ownerId:'s',consultationId:'c',counselorId:'demo',state:'booked'}],['individualInventory/manual',{createdById:'demo',studentId:'',caseHistory:'PRIVATE'}],['individualInventory/linked',{createdById:'demo',studentId:'s',caseHistory:'PRIVATE'}],['counselingNotes/c',{caseHistory:'PRIVATE'}],...extra]);
 const calls=[];const row=async(_,c,id)=>docs.has(`${c}/${id}`)?{id,data:docs.get(`${c}/${id}`),version:1}:null;
 const conn={execute:async(sql,args)=>{calls.push([sql,args]);if(sql.startsWith('SELECT collection'))return [[...docs].filter(([k,d])=>['profiles','assessments','consultations','counselingSessions','counselingScheduleSlots','referrals','individualInventory','transferRequests'].includes(k.split('/')[0])&&['assignedCounselorId','counselorId','createdById','requestedById','targetCounselorId'].some(f=>d[f]==='demo')).map(([k,data])=>({collection:k.split('/')[0],id:k.split('/')[1],data,version:1}))];if(sql.startsWith('DELETE FROM documents'))docs.delete(args.join('/'));return [{affectedRows:1}];}};
 const run=async confirmed=>{const before=structuredClone(docs);try{return await replaceDemoCounselorV55(conn,{oldId:'demo',account:next,profile:realProfile,actorId:'admin',confirmed,row,saveDoc:async(_,c,id,data)=>docs.set(`${c}/${id}`,structuredClone(data)),getAccountById:async()=>actual});}catch(e){docs.clear();for(const [k,v]of before)docs.set(k,v);throw e;}};
 return {docs,calls,run};
};
test('only exact seeded demo identity is replaceable, never a real account',async()=>{
 assert.ok(isSeededDemoCounselor(old,profile));assert.ok(isSeededDemoCounselor({...old,email:'counselor.chtm@mindtrack.test'},{...profile,email:'counselor.chtm@mindtrack.test',name:'MindTrack Demo Counselor (CHTM)',userNumber:'STAGING-DEMO-CHTM-COUNSELOR'}));
 const h=make({actual:{...old,email:'other@psu.edu.ph'},oldProfile:{...profile,email:'other@psu.edu.ph'}});await assert.rejects(h.run(true),{code:'counselor/duplicate-office'});assert.equal(h.calls.length,0);
});
test('confirmation required before changing demo assignment; confirmed handover preserves notes and original session author',async()=>{
 const h=make();await assert.rejects(h.run(false),{code:'counselor/demo-replacement-confirmation'});assert.equal(h.calls.length,0);
 await h.run(true);assert.equal(h.docs.get('profiles/s').assignedCounselorId,'real');assert.equal(h.docs.get('consultations/c').assignedCounselorId,'real');assert.equal(h.docs.get('counselingSessions/new').counselorId,'real');assert.equal(h.docs.get('counselingSessions/old').counselorId,'demo');assert.equal(h.docs.get('individualInventory/manual').createdById,'demo');assert.equal(h.docs.get('individualInventory/manual').assignedCounselorId,'real');assert.equal(h.docs.get('individualInventory/linked').caseHistory,'PRIVATE');assert.equal(h.docs.get('counselingNotes/c').caseHistory,'PRIVATE');assert.ok(h.docs.has('counselingScheduleSlots/real__2027-01-01__10:00'));assert.equal(h.docs.get('profiles/demo').disabled,true);assert.equal(h.docs.get('counselorDirectory/demo').active,false);assert.ok(h.calls.some(([sql])=>sql.startsWith('DELETE FROM sessions')));
});
test('pending transfer or conflicting reservation blocks handover with rollback',async()=>{
 for(const [extra,code] of [[[['transferRequests/t',{status:'Pending approval',requestedById:'demo'}]],'counselor/demo-pending-transfer'],[[['counselingScheduleSlots/real__2027-01-01__10:00',{state:'booked',ownerId:'other',consultationId:'other'}]],'counselor/demo-slot-conflict']]){const h=make({extra});const before=structuredClone(h.docs);await assert.rejects(h.run(true),{code});assert.deepEqual(h.docs,before);}
});
test('walk-in session snapshots freeze old notes, update current notes and never invent older snapshots',()=>{
 const first={sessionHistory:[{status:'Follow-up Counseling'}],caseHistory:'first',counselorRemarks:'first remark'};
 const saved={...first,sessionDocumentation:captureWalkInSessionDocumentation(null,first,'c')};
 const second={...saved,sessionHistory:[...saved.sessionHistory,{status:'Follow-up Counseling'}],caseHistory:'second'};
 const snap=captureWalkInSessionDocumentation(saved,second,'c');assert.equal(snap[0].caseHistory,'first');assert.equal(snap[1].caseHistory,'second');
 const updated=captureWalkInSessionDocumentation({...second,sessionDocumentation:snap},{...second,caseHistory:'edited'},'c');assert.equal(updated[0].caseHistory,'first');assert.equal(updated[1].caseHistory,'edited');
 const legacy={sessionHistory:[{},{},{}],caseHistory:'legacy'};assert.deepEqual(Object.keys(captureWalkInSessionDocumentation(legacy,legacy,'c')),['2']);
 const sensitive={...second,sessionDocumentation:snap};assert.equal(Object.hasOwn(presentDocumentForUser({role:'super_admin'},'individualInventory',sensitive),'sessionDocumentation'),false);assert.equal(Object.hasOwn(studentWalkInPreviewV19(sensitive,'i'),'sessionDocumentation'),false);
});
test('manual handover grants only new counselor access and does not allow client to change ownership',async()=>{
 const record={createdById:'demo',assignedCounselorId:'real',studentId:''};const user=id=>({id,role:'counselor',approval_status:'Approved',email_verified_at:'yes'});const can=(id,action,after)=>permitted({user:user(id),collection:'individualInventory',id:'i',action,before:record,after,lookup:async()=>null});assert.equal(await can('real','read'),true);assert.equal(await can('demo','read'),false);assert.equal(await can('real','update',{...record,assignedCounselorId:'other'}),false);
});
test('profile schedule combines current linked walk-in and latest online follow-up without other users, closed cases or duplicate old appointments',()=>{
 const online=[{id:'c',ownerId:'s',status:'Scheduled for counseling',date:'2027-01-01',time:'10:00',lastSessionNumber:2},{id:'r',ownerId:'s',status:'Rescheduled',date:'2027-01-04',time:'11:00'},{id:'done',ownerId:'s',status:'Terminated',date:'2027-01-05'},{id:'other',ownerId:'x',status:'Rescheduled',date:'2027-01-05'}];
 const sessions=[{consultationId:'c',ownerId:'s',sessionNumber:1,status:'Follow-up Counseling',date:'2027-01-01',time:'10:00'},{consultationId:'c',ownerId:'s',sessionNumber:2,status:'Scheduled',date:'2027-01-02',time:'11:00'}];
 const walk=[{id:'w',studentId:'s',status:'Follow-up Counseling',date:'2027-01-03',time:'12:00',sessionNumber:2,caseHistory:'PRIVATE'},{id:'wrong',studentId:'x',status:'Rescheduled',date:'2027-01-03',time:'12:00'},{id:'closed',studentId:'s',status:'Terminated',date:'2027-01-03',time:'12:00'}];
 const result=profileCounselingSchedule(online,sessions,walk,'s');assert.deepEqual(result.map(r=>[r.id,r.date,r.status]),[['online-c','2027-01-02','Follow-up Counseling'],['walkin-w','2027-01-03','Follow-up Counseling'],['online-r','2027-01-04','Rescheduled']]);assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
});
test('UI connects both account lists, session popup and profile schedule refresh',()=>{const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');assert.equal((read('src/App.jsx').match(/const result = await approveMindTrackAccount\(account.id\);\s*if \(!result\) return;/g)||[]).length,2);assert.match(read('src/pages/counselor/IndividualInventory.jsx'),/aria-haspopup="dialog"/);assert.match(read('src/components/UserProfileFullScreen.jsx'),/profileCounselingSchedule\(consultations, sessions, walkIns, profile.id\)/);assert.match(read('server/app.js'),/value.sessionDocumentation=captureWalkInSessionDocumentation/);});

test('V59: staff referrals use target college routing, not referrer student assignment; notes are preserved', async()=>{
 const h=make({extra:[['profiles/staff',{role:'teaching',department:'College of Industrial Technology'}],['referrals/r',{ownerId:'staff',referrerId:'staff',assignedCounselorId:'demo',department,assignedCounselorDepartment:department,status:'Received',remarks:'existing'}],['referralNotes/r',{caseHistory:'PRIVATE',updatedById:'demo'}]]});
 await h.run(true);
 assert.equal(h.docs.get('referrals/r').assignedCounselorId,'real');
 assert.equal(h.docs.get('referrals/r').ownerId,'staff');
 assert.equal(h.docs.get('referrals/r').remarks,'existing');
 assert.equal(h.docs.get('referralNotes/r').updatedById,'demo');
 assert.equal(h.docs.get('referralNotes/r').caseHistory,'PRIVATE');
 assert.equal(h.docs.get('profiles/staff').assignedCounselorId,undefined);
});
test('V59: cross-college, ambiguous or unrouted active referrals still block replacement before any writes',async()=>{
 for (const fields of [{department:'College of Industrial Technology',assignedCounselorDepartment:department},{department:'College of Industrial Technology'},{department:'',assignedCounselorDepartment:''}]) {
  const h=make({extra:[['referrals/r',{ownerId:'s',assignedCounselorId:'demo',status:'Received',...fields}]]});
  const before=structuredClone(h.docs); await assert.rejects(h.run(true),{code:'counselor/demo-case-conflict',message:/referrals: 1/});
  assert.deepEqual(h.docs,before);assert.equal(h.calls.length,1);
 }
});
test('V59: genuinely inconsistent active assessments or consultations still block; error names record type but no clinical content',async()=>{
 for(const collection of ['assessments','consultations']){
  const h=make({extra:[['profiles/other',{role:'student',assignedCounselorId:'otherCounselor'}],[`${collection}/mismatch`,{ownerId:'other',assignedCounselorId:'demo',status:'For review',caseHistory:'PRIVATE'}]]});
  const before=structuredClone(h.docs); await assert.rejects(h.run(true), e=>e.code==='counselor/demo-case-conflict' && e.message.includes(`${collection}: 1`) && !e.message.includes('PRIVATE'));
  assert.deepEqual(h.docs,before);assert.equal(h.calls.length,1);
 }
});
test('V59: finalized reviewed assessment for another current counselor is preserved, never handed over; unreviewed active mismatch blocks',async()=>{
 const historical={ownerId:'other',assignedCounselorId:'demo',status:'Counseling is optional',reviewed:true,counselorRemarks:'PRIVATE'};
 const h=make({extra:[['assessments/historical',historical]]});await h.run(true);assert.deepEqual(h.docs.get('assessments/historical'),historical);
 const bad=make({extra:[['assessments/historical',{...historical,reviewed:false}]]});await assert.rejects(bad.run(true),{code:'counselor/demo-case-conflict'});
});
