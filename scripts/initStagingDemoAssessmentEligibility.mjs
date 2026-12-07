// STAGING-ONLY: initialize the demo student's first assessment eligibility.
// DOES NOT touch production, other users, existing locks, or existing assessments.
// Run once after confirming staging app DATABASE_URL points to the staging DB.
import 'dotenv/config';
import { pool, transaction, row, saveDoc } from '../server/db.js';

const requiredEnvironment = 'staging';
const requiredConfirmation = 'INIT_STAGING_DEMO_STUDENT';
const email = 'student@mindtrack.test';
const rawUrl = process.env.DATABASE_URL || process.env.MYSQL_URL || '';

if (process.env.RAILWAY_ENVIRONMENT_NAME !== requiredEnvironment ||
    process.env.MINDTRACK_ELIGIBILITY_INIT_CONFIRM !== requiredConfirmation) {
  throw new Error('Refusing initialization: only the Railway staging environment with explicit confirmation is allowed.');
}
let url;
try { url = new URL(rawUrl); }
catch { throw new Error('Refusing initialization: invalid/missing DATABASE_URL.'); }
if (!['mysql:', 'mysql2:'].includes(url.protocol) ||
    !url.hostname.endsWith('.railway.internal')) {
  throw new Error('Refusing initialization: requires private staging Railway MySQL URL.');
}

try {
  const result = await transaction(async conn => {
    const [accounts] = await conn.execute(
      `SELECT id, email, role, approval_status, email_verified_at, disabled
       FROM accounts WHERE email=? FOR UPDATE`, [email]
    );
    if (accounts.length !== 1) throw new Error('Exactly one demo student account must exist.');
    const student = accounts[0];
    if (student.role !== 'student' || student.approval_status !== 'Approved' ||
        !student.email_verified_at || student.disabled) {
      throw new Error('Demo student must be approved, verified and enabled.');
    }
    const profile = await row(conn, 'profiles', student.id, true);
    if (!profile || profile.data.role !== 'student' ||
        profile.data.email?.toLowerCase() !== email) {
      throw new Error('Matching demo student profile not found.');
    }
    if (!profile.data.assignedCounselorId) {
      throw new Error('Demo student has no assigned counselor. Repair assignment first.');
    }
    const [activeCounselor] = await conn.execute(
      `SELECT counselor_id FROM counselor_assignments WHERE counselor_id=? AND active=1`,
      [profile.data.assignedCounselorId]
    );
    if (activeCounselor.length !== 1) {
      throw new Error('Assigned demo counselor is not active.');
    }
    const existingLock = await row(conn, 'assessmentLocks', student.id, true);
    if (existingLock) {
      if (existingLock.data.status === 'Eligible') return 'already-eligible';
      throw new Error(`Existing assessment lock is ${String(existingLock.data.status)}. No overwrite permitted.`);
    }
    const [assessments] = await conn.execute(
      `SELECT id FROM documents WHERE collection='assessments' AND owner_id=? LIMIT 1`,
      [student.id]
    );
    if (assessments.length) {
      throw new Error('Assessment history exists without a lock. Manual review required; no eligibility granted.');
    }
    const now = new Date().toISOString();
    await saveDoc(conn, 'assessmentLocks', student.id, {
      ownerId: student.id,
      latestAssessmentId: '',
      status: 'Eligible',
      earlyReassessmentAllowed: false,
      createdAt: now,
      updatedAt: now,
    });
    return 'created';
  });
  console.log(result === 'created'
    ? 'SUCCESS: Initial assessment eligibility created for staging demo student.'
    : 'SUCCESS: Staging demo student is already Eligible; nothing changed.');
} finally {
  await pool.end();
}
