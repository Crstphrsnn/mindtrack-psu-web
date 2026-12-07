// MindTrack counselor replacement preflight. Read-only, aggregate output only.
// Place this file under scripts/ and run: node scripts/auditCounselorReplacement.mjs
import { pool } from '../server/db.js';
import { canonicalCollegeName } from '../src/config/collegeRoster.js';

const norm = v => String(v ?? '').trim().toLowerCase();
const college = v => norm(canonicalCollegeName(String(v ?? '').trim()));
const marker = p => /@mindtrack\.test$/i.test(p.email || '') || /^(STAGING-)?DEMO-/i.test(p.userNumber || '');
const fields = ['role','department','userNumber','assignedCounselorId','counselorId','createdById','studentId','ownerId','requestedById','targetCounselorId','status','consultationId'];
const projections = fields.map(f => `JSON_UNQUOTE(JSON_EXTRACT(data, '$.${f}')) AS \`${f}\``).join(', ');
const collections = ['profiles','assessments','consultations','counselingSessions','counselingScheduleSlots','referrals','individualInventory','transferRequests'];
const isApproved = a => a.approval_status === 'Approved' && !a.disabled && Boolean(a.email_verified_at);
let conn;
try {
  conn = await pool.getConnection();
  await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await conn.query('START TRANSACTION READ ONLY');
  const [accounts] = await conn.query(`SELECT id,email,role,approval_status,disabled,email_verified_at FROM accounts`);
  const [assignments] = await conn.query('SELECT counselor_id,department,active FROM counselor_assignments WHERE active=1');
  const [docs] = await conn.execute(`SELECT collection,id,${projections} FROM documents WHERE collection IN (${collections.map(()=>'?').join(',')})`,collections);
  const profile = new Map(docs.filter(d=>d.collection==='profiles').map(d=>[d.id,d]));
  const account = new Map(accounts.map(a=>[a.id,{...profile.get(a.id),...a}]));
  const by = c => docs.filter(d=>d.collection===c);
  const cases = new Map(by('consultations').map(d=>[d.id,d]));
  const studentKind = id => {
    const a = account.get(id);
    if (!a || a.role !== 'student' || !profile.has(id)) return 'unverified';
    if (marker(a)) return 'demo-marked';
    return isApproved(a) ? 'non-demo-approved' : 'unverified';
  };
  const counts = (rows, owner) => {
    const result = {'total':rows.length,'demo-marked':0,'non-demo-approved':0,'unverified':0};
    for(const d of rows) result[studentKind(owner(d))]++;
    return result;
  };
  const report = assignments.map((s,i)=>{
    const id=s.counselor_id, p=account.get(id);
    const assigned = d=>d.assignedCounselorId===id;
    const students=by('profiles').filter(d=>d.role==='student'&&assigned(d));
    const studentIds=new Set(students.map(d=>d.id));
    const walkIns=by('individualInventory').filter(d=>d.createdById===id||studentIds.has(d.studentId));
    const referrals=by('referrals').filter(assigned);
    const candidates=accounts.filter(a=>a.role==='counselor'&&a.id!==id&&a.approval_status==='Pending approval'&&!a.disabled&&profile.has(a.id)&&college(profile.get(a.id).department)===college(s.department));
    return {
      office:s.department, activeCounselorDemoMarker:Boolean(p&&marker(p)), activeCounselorVerifiedApproved:Boolean(p&&isApproved(p)),
      pendingCounselors:candidates.length, pendingEmailVerified:candidates.filter(a=>a.email_verified_at).length,
      pendingVerifiedNonDemo:candidates.filter(a=>a.email_verified_at&&!marker(account.get(a.id)||{} )&&/@psu\.edu\.ph$/i.test(a.email)).length,
      students:counts(students,d=>d.id), assessments:counts(by('assessments').filter(assigned),d=>d.ownerId),
      counselingRequests:counts(by('consultations').filter(assigned),d=>d.ownerId),
      counselingSessions:counts(by('counselingSessions').filter(d=>d.counselorId===id),d=>d.ownerId||cases.get(d.consultationId)?.ownerId),
      scheduleSlots:counts(by('counselingScheduleSlots').filter(d=>d.counselorId===id),d=>d.ownerId||cases.get(d.consultationId)?.ownerId),
      referralsRequireManualReview:referrals.length,
      walkInLinked:counts(walkIns.filter(d=>d.studentId&&d.studentId!=='null'),d=>d.studentId),
      walkInUnlinkedRequireManualReview:walkIns.filter(d=>!d.studentId||d.studentId==='null').length,
      pendingTransfersRequireReview:by('transferRequests').filter(d=>d.status==='Pending approval'&&(d.requestedById===id||d.targetCounselorId===id)).length,
      assignedStudentsOutsideOffice:students.filter(d=>college(d.department)!==college(s.department)).length
    };
  });
  const activeIds=new Set(assignments.map(a=>a.counselor_id));
  const summary={mode:'READ ONLY - no database records changed',environment:process.env.RAILWAY_ENVIRONMENT_NAME||'local or unspecified',activeOffices:report,studentsAssignedToInactiveOrMissingCounselor:by('profiles').filter(d=>d.role==='student'&&d.assignedCounselorId&&d.assignedCounselorId!=='null'&&!activeIds.has(d.assignedCounselorId)).length,warning:'Non-demo-approved is a candidate category, NOT proof of legitimate clinical data. Authorized review is required. Referral subjects and unlinked walk-ins cannot safely be classified automatically. Counts overlap across collections.'};
  console.log(JSON.stringify(summary,null,2));
} catch(e) {
  console.error('Audit failed:', e.code || e.name || 'Error');
  process.exitCode=1;
} finally {
  if(conn){try{await conn.rollback();}finally{conn.release();}}
  await pool.end();
}
