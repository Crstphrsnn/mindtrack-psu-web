// STAGING ONLY: 4 synthetic, approved demo identities per configured PSU Lingayen college.
// Does not mutate existing users. Rollback all NEW inserts on any failure.
// Run only after backing up staging MySQL, with an explicit one-time confirmation.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool, transaction, row, saveDoc } from '../server/db.js';
import { makeSixCollegeDemoPlan } from './stagingCollegeDemoPlan.mjs';

const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const env = String(process.env.RAILWAY_ENVIRONMENT_NAME || '').trim();
const confirm = String(process.env.MINDTRACK_COLLEGE_SEED_CONFIRM || '').trim();
const urlStr = process.env.DATABASE_URL || process.env.MYSQL_URL || '';
assert(env === 'staging', 'REFUSED: only Railway staging is permitted.');
assert(confirm === 'CREATE_SIX_COLLEGE_STAGING_DEMOS', 'REFUSED: set MINDTRACK_COLLEGE_SEED_CONFIRM=CREATE_SIX_COLLEGE_STAGING_DEMOS.');
assert(urlStr, 'REFUSED: missing private Railway MySQL DATABASE_URL.');
const url = new URL(urlStr);
assert(['mysql:', 'mysql2:'].includes(url.protocol) && url.hostname.endsWith('.railway.internal'),
  'REFUSED: DATABASE_URL must be private MySQL inside Railway staging (not local or public endpoint).');
const password = String(process.env.DEMO_PASSWORD || '');
assert(Buffer.byteLength(password, 'utf8') >= 12 && Buffer.byteLength(password, 'utf8') <= 72,
  'Set DEMO_PASSWORD to a private strong password of 12–72 bytes.');

const plan = makeSixCollegeDemoPlan();
const all = plan.flatMap(college => college.accounts);
assert(new Set(all.map(a => a.email)).size === 24, 'Refused: demo email address collision.');
const now = () => new Date().toISOString();

try {
  // Hash before acquiring a DB transaction to minimize lock time.
  const hash = await bcrypt.hash(password, 12);
  const result = await transaction(async conn => {
    // Abort without writes if existing counselor assignments belong to anyone other
    // than the exact demo counselor for that college. The DB allows one active office counselor.
    const [matches] = await conn.execute(
      `SELECT a.id,a.email,a.role,a.approval_status,a.email_verified_at,a.disabled,
              d.data AS profile_json
       FROM accounts a LEFT JOIN documents d ON d.collection='profiles' AND d.id=a.id
       WHERE a.email IN (${all.map(()=>'?').join(',')})`, all.map(a=>a.email));
    const found = new Map(matches.map(r => [r.email.toLowerCase(), r]));
    const counselorIds = new Map();
    for (const group of plan) {
      for (const a of group.accounts) {
        const ex = found.get(a.email);
        if (!ex) continue;
        const profile = typeof ex.profile_json === 'string' ? JSON.parse(ex.profile_json) : ex.profile_json;
        assert(ex.role === a.role && ex.approval_status === 'Approved' && ex.email_verified_at && !ex.disabled &&
          profile?.department === group.department && profile?.role === a.role,
          `REFUSED: existing ${a.email} differs in role/department/verification/approval. No data modified.`);
        if (a.role === 'counselor') counselorIds.set(group.code, ex.id);
      }
      const expected = group.accounts.find(a => a.role==='counselor');
      const [[active] = []] = await conn.execute(
        'SELECT counselor_id FROM counselor_assignments WHERE active_department=? AND active=1',
        [group.department.toLowerCase()]);
      const demoCounselor = found.get(expected.email);
      assert(!active || (demoCounselor && active.counselor_id === demoCounselor.id),
        `REFUSED: ${group.department} already has an active counselor who is not the designated demo account. No data modified.`);
      if (demoCounselor) {
        assert(active && active.counselor_id === demoCounselor.id,
          `REFUSED: existing ${expected.email} is missing its active counselor assignment.`);
        const directory = await row(conn,'counselorDirectory',demoCounselor.id);
        assert(directory?.data?.active === true && directory.data.department === group.department,
          `REFUSED: existing ${expected.email} counselor directory is not active or has a different college.`);
      }
    }

    const written = [], skipped=[];
    // Create counselors FIRST in each group, ensuring assigned students have correct IDs.
    for (const group of plan) {
      for (const a of group.accounts) {
        const existing = found.get(a.email);
        if (existing) {
          skipped.push(a.email);
          continue; // Never reset password or change a pre-existing account.
        }
        const id = randomUUID(), stamp = now();
        const counselorId = a.role === 'student' ? counselorIds.get(group.code) : '';
        assert(a.role !== 'student' || counselorId, `REFUSED: no counselor for ${group.department}.`);
        await conn.execute(
          "INSERT INTO accounts (id,email,password_hash,role,email_verified_at,approval_status) VALUES (?,?,?,?,NOW(3),'Approved')",
          [id, a.email, hash, a.role]
        );
        await saveDoc(conn,'profiles',id,{
          name:a.name,email:a.email,role:a.role,department:group.department,program:a.program,
          userNumber:a.userNumber,gender:'Female',active:true,disabled:false,
          approvalStatus:'Approved',approvedAt:stamp,approvedBy:'staging-college-demo-seeder',
          assignedCounselorId:counselorId || '',
          assignedCounselorName:a.role==='student' ? group.accounts[0].name : '',
          assignedCounselorDepartment:a.role==='student' ? group.department : '',
          createdAt:stamp,updatedAt:stamp,
        });
        await saveDoc(conn,'privateProfiles',id,{
          phoneNumber:'09170000000',address:'Synthetic staging demo profile',facebookAccount:'',
          contactPersonName:a.role==='student' ? 'Demo Emergency Contact' : '',
          contactPersonPhone:a.role==='student' ? '09180000000' : '',updatedAt:stamp,
        });
        if (a.role === 'counselor') {
          counselorIds.set(group.code,id);
          await conn.execute(
            'INSERT INTO counselor_assignments (counselor_id,department,active_department,active) VALUES (?,?,?,1)',
            [id,group.department,group.department.toLowerCase()]
          );
          await saveDoc(conn,'counselorDirectory',id,{
            counselorId:id,name:a.name,email:a.email,department:group.department,active:true,
            approvedAt:stamp,approvedBy:'staging-college-demo-seeder',updatedAt:stamp,
          });
        }
        if (a.role === 'student') {
          // Fresh test users are eligible for first assessment and counseling request.
          // Do not create/alter locks belonging to existing students.
          await saveDoc(conn,'assessmentLocks',id,{
            ownerId:id,latestAssessmentId:'',status:'Eligible',earlyReassessmentAllowed:false,
            createdAt:stamp,updatedAt:stamp,
          });
          await saveDoc(conn,'counselingActiveLocks',id,{
            ownerId:id,consultationId:'',active:false,createdAt:stamp,updatedAt:stamp,
          });
        }
        written.push(a.email);
      }
    }
    return { written, skipped };
  });
  console.log('STAGING six-college demo accounts: committed.');
  console.log(`New accounts: ${result.written.length}; existing matching demos left unchanged: ${result.skipped.length}.`);
  console.log('NEW EMAILS (all synthetic; do not send real email to these addresses):');
  for (const group of plan) {
    console.log(`${group.department}: ${group.accounts.map(a=>a.email).join(', ')}`);
  }
  console.log('New accounts use the private DEMO_PASSWORD set in staging Variables.');
  console.log('Existing demo accounts KEEP THEIR OLD PASSWORDS; no password was reset.');
  console.log('Remove DEMO_PASSWORD and MINDTRACK_COLLEGE_SEED_CONFIRM after successful deployment.');
} finally {
  await pool.end();
}
