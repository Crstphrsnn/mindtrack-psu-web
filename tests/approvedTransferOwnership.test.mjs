import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyCounselorTransfer } from '../server/transferApproval.mjs';
import { permitted } from '../server/security.js';
import { presentDocumentForUser } from '../server/adminAssessmentView.js';
import { isRegisteredAssignedOrFormerStudent } from '../src/utils/collegeCounselorStudentAccess.mjs';

const ccs='College of Computing Sciences';
const cit='College of Industrial Technology';
const counsel = id => ({id,role:'counselor',approval_status:'Approved',disabled:0,email_verified_at:'2026-11-21'});
const sample = () => new Map(Object.entries({
  'transferRequests/t1':{ownerId:'s1',ownerName:'Test Student',requestedById:'ccs',targetCounselorId:'cit',targetCounselorName:'New Counselor',status:'Pending approval',reason:'Transfer'},
  'profiles/s1':{id:'s1',role:'student',name:'Test Student',email:'demo@mindtrack.test',department:ccs,assignedCounselorId:'ccs',approvalStatus:'Approved'},
  'profiles/ccs':{role:'counselor',department:ccs},
  'profiles/cit':{role:'counselor',department:cit},
  'counselorDirectory/cit':{active:true,name:'New Counselor',department:cit},
  'assessments/a1':{ownerId:'s1',assignedCounselorId:'ccs',status:'For review'},
  'assessments/a2':{ownerId:'s1',assignedCounselorId:'ccs',status:'Counseling is optional'},
  'consultations/c1':{ownerId:'s1',assignedCounselorId:'ccs',department:ccs,date:'2026-11-26',time:'1:00 PM',status:'Scheduled for counseling'},
  'consultations/c2':{ownerId:'s1',assignedCounselorId:'ccs',department:ccs,date:'2026-11-10',time:'11:00 AM',status:'Terminated'},
  'counselingSessions/se1':{ownerId:'s1',consultationId:'c1',counselorId:'ccs',date:'2026-11-26',status:'Scheduled',remarks:'Follow up'},
  'counselingSessions/se2':{ownerId:'s1',consultationId:'c2',counselorId:'ccs',date:'2026-11-10',status:'Terminated',remarks:'Completed'},
  'counselingScheduleSlots/ccs__2026-11-26__1:00PM':{ownerId:'s1',consultationId:'c1',counselorId:'ccs',date:'2026-11-26',time:'1:00 PM',state:'booked'},
}));
const mock = data => {
  const stored = new Map([...data].map(([k,v])=>[k,structuredClone(v)]));
  const conn = { async execute(query, params) {
    const [collection,id] = params;
    if (query.startsWith('SELECT id,data,version FROM documents')) {
      return [[...stored].filter(([key,v]) => key.startsWith(`${collection}/`) && v.ownerId===id)
        .map(([key,v])=>({id:key.split('/')[1],data:JSON.stringify(v),version:1}))];
    }
    if (query.startsWith('DELETE FROM documents')) {
      stored.delete(`${collection}/${id}`); return [{affectedRows:1}];
    }
    throw new Error(`Unexpected database statement: ${query}`);
  }};
  const row = async (_conn,col,id) => stored.has(`${col}/${id}`) ? {id,data:structuredClone(stored.get(`${col}/${id}`)),version:1} : null;
  const saveDoc = async (_conn,col,id,value) => stored.set(`${col}/${id}`,structuredClone(value));
  return {conn,row,saveDoc,stored};
};
const run = (db,id='cit') => applyCounselorTransfer(db.conn,{transferId:'t1',actor:counsel(id),row:db.row,saveDoc:db.saveDoc});
const access = (db,actor,collection,id,action,before,after) => permitted({conn:db.conn,user:counsel(actor),collection,id,action,before,after,
  lookup:(col,docId)=>db.row(db.conn,col,docId)});

test('CCS → CIT transfer moves all assessment cases, counseling cases, future sessions, and bookings',async(t)=>{
  // Freeze the clock relative to the fixture; do not depend on the date of the test run.
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-11-25T08:00:00Z')});
  const db=mock(sample());
  const done=await run(db);
  assert.deepEqual(done.counts,{assessments:2,consultations:2,sessions:1,bookings:1});
  const student=db.stored.get('profiles/s1');
  assert.equal(student.department,ccs,'student college/program do not change');
  assert.equal(student.assignedCounselorId,'cit');
  assert.equal(student.lastTransferRequestId,'t1');
  assert.deepEqual(student.previousCounselorIds,['ccs']);
  assert.equal(db.stored.get('transferRequests/t1').status,'Approved');
  for (const id of ['a1','a2']) assert.equal(db.stored.get(`assessments/${id}`).assignedCounselorId,'cit');
  for (const id of ['c1','c2']) assert.equal(db.stored.get(`consultations/${id}`).assignedCounselorId,'cit');
  assert.equal(db.stored.get('counselingSessions/se1').counselorId,'cit');
  assert.equal(db.stored.get('counselingSessions/se2').counselorId,'ccs','completed session attribution preserved');
  assert.equal(db.stored.has('counselingScheduleSlots/ccs__2026-11-26__1:00PM'),false);
  assert.equal(db.stored.get('counselingScheduleSlots/cit__2026-11-26__1:00PM').counselorId,'cit');
  assert.equal(isRegisteredAssignedOrFormerStudent(student,{id:'cit',role:'counselor',department:cit}),true);
  assert.equal(isRegisteredAssignedOrFormerStudent(student,{id:'ccs',role:'counselor',department:ccs}),true);
  assert.equal(isRegisteredAssignedOrFormerStudent(student,{id:'other',role:'counselor',department:cit}),false);
  assert.equal((await run(db)).alreadyApplied,true,'sync is safe to repeat');
});

test('CCS old cases remain read-only; CIT can edit, but private notes belong to CIT',async()=>{
  const db=mock(sample());await run(db);
  for(const [collection,id] of [['assessments','a1'],['consultations','c1']]) {
    const current=db.stored.get(`${collection}/${id}`);
    assert.equal(await access(db,'ccs',collection,id,'read',current,null),true);
    assert.equal(await access(db,'ccs',collection,id,'update',current,{...current,status:'Terminated'}),false);
    assert.equal(await access(db,'cit',collection,id,'read',current,null),true);
    assert.equal(await access(db,'cit',collection,id,'update',current,{...current,status:collection==='assessments'?'Counseling is optional':'Rescheduled'}),true);
    assert.equal(await access(db,'other',collection,id,'read',current,null),false);
  }
  const profile=db.stored.get('profiles/s1');
  assert.equal(await access(db,'cit','profiles','s1','read',profile,null),true);
  assert.equal(await access(db,'ccs','profiles','s1','read',profile,null),true);
  assert.equal(await access(db,'ccs','privateProfiles','s1','read',{},null),false);
  assert.equal(await access(db,'cit','privateProfiles','s1','read',{},null),true);
  const caseData=db.stored.get('consultations/c1');
  assert.equal(await access(db,'ccs','counselingNotes','c1','read',{},null),false);
  assert.equal(await access(db,'cit','counselingNotes','c1','read',{},null),true);
  const legacy={...caseData,privateNotes:{caseHistory:'SECRET'},nested:{observation:'SECRET'},counselorRemarks:'Please attend'};
  const redacted=presentDocumentForUser(counsel('ccs'),'consultations',legacy);
  assert.equal(JSON.stringify(redacted).includes('SECRET'),false);
  assert.equal(redacted.counselorRemarks,'Please attend');
});

test('Approved legacy transfer repairs missing case assignments and old calendar booking',async()=>{
  const data=sample();
  data.set('transferRequests/t1',{...data.get('transferRequests/t1'),status:'Approved',approvedById:'cit'});
  data.set('profiles/s1',{...data.get('profiles/s1'),assignedCounselorId:'cit',lastTransferRequestId:'t1'});
  data.set('consultations/c1',{...data.get('consultations/c1'),assignedCounselorId:'cit',lastTransferRequestId:'t1'});
  const db=mock(data);
  const result=await run(db);
  assert.equal(result.counts.bookings,1);
  assert.equal(db.stored.get('consultations/c2').assignedCounselorId,'cit');
  assert.equal(db.stored.get('assessments/a1').assignedCounselorId,'cit');
  assert.equal(db.stored.has('counselingScheduleSlots/ccs__2026-11-26__1:00PM'),false);
});

test('Approval rejects mismatched recipient and stale student assignment',async()=>{
  const db=mock(sample());
  await assert.rejects(run(db,'ccs'),{code:'permission-denied'});
  const bad=mock(sample());bad.stored.set('profiles/s1',{...bad.stored.get('profiles/s1'),assignedCounselorId:'other'});
  await assert.rejects(run(bad),{code:'transfer/stale-assignment'});
});

test('Existing target slot conflict blocks transfer rather than double-booking',async()=>{
  const data=sample();
  data.set('counselingScheduleSlots/cit__2026-11-26__1:00PM',{
    ownerId:'other-student',consultationId:'c_other',counselorId:'cit',state:'booked',date:'2026-11-26',time:'1:00 PM',
  });
  const db=mock(data);
  await assert.rejects(run(db),{code:'transfer/schedule-conflict',status:409});
  // In production, the entire endpoint is wrapped by the MySQL transaction
  // and all preceding row updates are rolled back on this error.
});

test('generic client API cannot forge Approved state or partial reassignment',async()=>{
  const db=mock(sample());const before=db.stored.get('transferRequests/t1');
  const approved={...before,status:'Approved',approvedById:'cit'};
  assert.equal(await access(db,'cit','transferRequests','t1','update',before,approved),false);
  const profile=db.stored.get('profiles/s1');
  assert.equal(await access(db,'cit','profiles','s1','update',profile,{...profile,assignedCounselorId:'cit'}),false);
});

test('screens use read-only history and new assignment for schedule and profiles',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const hook=readFileSync(new URL('../src/hooks/useRows.js',import.meta.url),'utf8');
  const profile=readFileSync(new URL('../src/components/UserProfileFullScreen.jsx',import.meta.url),'utf8');
  const transfers=readFileSync(new URL('../src/pages/counselor/CounselorTransfers.jsx',import.meta.url),'utf8');
  assert.ok(app.includes('activeDepartmentRows'));
  assert.ok(app.includes('transferredAssignedRows'));
  assert.ok(app.includes('Transferred assessment — read-only history'));
  assert.ok(hook.includes('Case History includes former assignments'));
  assert.ok(profile.includes('Private counselor notes remain accessible'));
  assert.ok(transfers.includes('Sync approved transfer / Repair schedule'));
});
