import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchWalkInIdentity, safeWalkInPreview } from '../server/walkInIdentity.mjs';

const read = path => readFileSync(new URL(path, import.meta.url),'utf8');
const student={userNumber:'23-LN 1234',email:'23ln1234_ms@psu.edu.ph'};

test('walk-in matches institutional email without relying on name',()=>{
  assert.equal(matchWalkInIdentity({studentName:'Somebody Else',studentEmail:'23LN1234_MS@PSU.EDU.PH'},student),'verified institutional email');
  assert.equal(matchWalkInIdentity({studentName:'Same Student'},student),null);
});
test('student number matching normalizes formatting but rejects mismatch',()=>{
  assert.equal(matchWalkInIdentity({studentNumber:'23LN1234'},student),'student number');
  assert.equal(matchWalkInIdentity({studentNumber:'00LN9999'},student),null);
});
test('conflicting identifiers do not merge separate students',()=>{
  assert.equal(matchWalkInIdentity({studentNumber:'23LN1234',studentEmail:'someone_else@psu.edu.ph'},student),null);
  assert.equal(matchWalkInIdentity({studentNumber:'00LN9999',studentEmail:student.email},student),null);
  assert.equal(matchWalkInIdentity({studentNumber:'23LN1234',studentEmail:student.email},student),'student number and verified email');
});
test('previews never include counselor private notes, contact information or email',()=>{
  const preview=safeWalkInPreview({studentName:'Test',status:'Follow-up Counseling',studentEmail:student.email,studentNumber:'23LN1234',
    caseHistory:'Secret',sessionSummary:'Confidential',recommendations:'Private',counselorObservation:'Private',
    sessionHistory:[{status:'Scheduled for counseling',date:'2026-12-03',time:'08:00',sessionNumber:1,privateNotes:'secret'}]},'inventory1','verified institutional email');
  assert.equal(preview.caseHistory,undefined);
  assert.equal(preview.studentEmail,undefined);
  assert.equal(preview.sessionHistory[0].privateNotes,undefined);
  assert.equal(preview.sessionHistory[0].sessionNumber,1);
});
test('new walk-in entries support number/email and old entries stay editable',()=>{
  const service=read('../src/services/individualInventoryService.js');
  const page=read('../src/pages/counselor/IndividualInventory.jsx');
  assert.match(service,/studentNumber.*studentEmail|studentEmail.*studentNumber/);
  assert.match(page,/Student Number \(for future account matching\)/);
  assert.match(page,/Institutional Email \(for future account matching\)/);
  assert.match(page,/beginEdit/);
});
test('server restricts link operation to current counselor + verified student + own manual entry',()=>{
  const app=read('../server/app.js');
  assert.match(app,/app\.post\('\/api\/walkin\/link',requireSession/);
  assert.match(app,/profile\.assignedCounselorId !== counselor\.id/);
  assert.match(app,/account\.email_verified_at/);
  assert.match(app,/\(found\.data\.assignedCounselorId \|\| found\.data\.createdById\)!==req\.user\.id/);
  assert.match(app,/uniqueNumberOrEmail\(conn,found\.data,profile\)/);
  assert.match(app,/await saveDoc\(conn,'individualInventory'/);
});
test('generic document writes cannot silently change studentId',()=>{
  const security=read('../server/security.js');
  assert.match(security,/same\(before\.studentId,after\.studentId\)/);
  assert.match(security,/'studentNumber','studentEmail'/);
  assert.doesNotMatch(security,/['"]linkedById['"]\s*,?\s*['"]linkedAt['"]\s*\]/);
});
test('linked walk-in timeline appears in the counselor request, not student/admin screens',()=>{
  const app=read('../src/App.jsx');
  const component=read('../src/components/WalkInCounselingHistory.jsx');
  assert.match(app,/user\.role === "counselor" && !requestIsReadOnly\(selected\)/);
  assert.match(app,/<WalkInCounselingHistory key=\{selected\.id\} studentId=\{selected\.ownerId\}/);
  assert.match(component,/Verify & Link Walk-in/);
  assert.match(component,/No linked walk-in session yet/);
});
