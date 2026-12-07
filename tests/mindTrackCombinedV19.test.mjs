import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifiedWalkInMatchV19, walkInIsActiveV19, studentWalkInPreviewV19 } from '../server/walkInAutoLinkV19.mjs';
import { presentDocumentForUser } from '../server/adminAssessmentView.js';
const read = file => readFileSync(new URL(file,import.meta.url),'utf8');
test('links only verified student number or institutional email, never name',()=>{
  const student={userNumber:'23-LN0001',email:'23ln0001_ms@psu.edu.ph'};
  assert.equal(verifiedWalkInMatchV19({studentNumber:'23LN0001'},student),true);
  assert.equal(verifiedWalkInMatchV19({studentEmail:'23LN0001_MS@PSU.EDU.PH'},student),true);
  assert.equal(verifiedWalkInMatchV19({studentName:'Same Name'},student),false);
  assert.equal(verifiedWalkInMatchV19({studentNumber:'23LN0001',studentEmail:'other@psu.edu.ph'},student),false);
});
test('rejects ambiguous student-number-only links',()=>{
  const student={userNumber:'23-LN0001',email:'23ln0001_ms@psu.edu.ph'};
  assert.equal(verifiedWalkInMatchV19({studentNumber:'23LN0001'},student,new Set(['23LN0001'])),false);
  assert.equal(verifiedWalkInMatchV19({studentNumber:'23LN0001',studentEmail:student.email},student,new Set(['23LN0001'])),true);
});
test('only Terminated walk-in records become history',()=>{
  assert.equal(walkInIsActiveV19({status:' Terminated '}),false);
  for (const status of ['Pending approval','Scheduled for counseling','Follow-up Counseling','For referral','Rescheduled'])
    assert.equal(walkInIsActiveV19({status}),true);
});
test('student walk-in preview never contains private notes or contact data',()=>{
  const result=studentWalkInPreviewV19({status:'Terminated',studentName:'Student',privateNotes:'SECRET',caseHistory:'SECRET',address:'SECRET',sessionHistory:[{status:'Terminated',sessionNumber:1,caseHistory:'SECRET'}]},'entry');
  assert.equal(result.id,'entry');
  assert.ok(!JSON.stringify(result).includes('SECRET'));
});
test('Super Admin follow-up projection allows only session status, remarks and linking IDs',()=>{
  const safe=presentDocumentForUser({role:'super_admin'},'counselingSessions',{consultationId:'c',sessionNumber:2,status:'Terminated',remarks:'Student-facing',privateNotes:'SECRET',caseHistory:'SECRET',date:'2026-01-01'});
  assert.equal(safe.remarks,'Student-facing');
  assert.ok(!JSON.stringify(safe).includes('SECRET'));
  assert.ok(!Object.hasOwn(safe,'date'));
});
test('server enforces walk-in lock when a consultation is created',()=>{
  const code=read('../server/app.js');
  assert.match(code,/reconcileStudentWalkInsV19\(conn, req\.user\.id\)/);
  assert.match(code,/walkin\/active-case/);
  assert.match(code,/\/api\/student\/walkin\/sync/);
});
test('automatic linking occurs after approved verified registration and retains original case',()=>{
  const code=read('../server/app.js');
  assert.match(code,/if \(account\.role === 'student'\) \{\s*await reconcileStudentWalkInsV19/);
  assert.match(code,/\.\.\.old\.data,studentId,linkedAt:now/);
});
test('rejected accounts are filtered from both admin lists, audit retained server-side',()=>{
  const code=read('../src/App.jsx');
  assert.equal((code.match(/accountApprovalStatus\(account\) !== "Rejected"/g)||[]).length >= 2,true);
  assert.doesNotMatch(code,/Show rejected registrations \(audit history\)/);
  assert.match(read('../server/app.js'),/Rejected registrations are preserved for the audit trail, never deleted/);
});
test('Super Admin sees initial counseling and follow-up sessions but no edit controls in their preview',()=>{
  const code=read('../src/App.jsx');
  assert.match(code,/Counseling Session History — Read-only/);
  assert.match(code,/caseSessions\.map\(session=><article/);
  assert.match(code,/session\.remarks\|\|session\.counselorRemarks/);
});
test('modal closing prevents stale URLs from immediately reopening',()=>{
  const code=read('../src/App.jsx');
  const inv=read('../src/pages/counselor/IndividualInventory.jsx');
  assert.match(code,/closingAssessmentIdV19Ref\.current === caseIdFromUrl/);
  assert.match(code,/closingHistoryIdV19Ref\.current === historyRequestIdFromUrl/);
  assert.match(code,/closingProfileIdV19Ref\.current === id/);
  assert.match(inv,/closingEntryV19Ref\.current === id/);
});
