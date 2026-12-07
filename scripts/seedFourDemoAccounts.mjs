// MindTrack: four LOCAL-ONLY demo accounts (does not create a Super Admin).
// Do not run this against a real/staging/production database containing user data.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool, transaction, saveDoc } from '../server/db.js';
import { COLLEGE_OPTIONS, collegePrograms } from '../src/config/collegeRoster.js';

// The existing login endpoint accepts seeded .test addresses; normal public
// registration continues to require actual authorized @psu.edu.ph accounts.
const host = String(process.env.DB_HOST || '127.0.0.1').trim().toLowerCase();
if (
  process.env.NODE_ENV !== 'development' ||
  !['127.0.0.1', 'localhost', '::1'].includes(host) ||
  process.env.DATABASE_URL ||
  process.env.MYSQL_URL
) {
  throw new Error('Local demo seeding requires NODE_ENV=development, a localhost DB_HOST, and no DATABASE_URL/MYSQL_URL.');
}

const department = String(process.env.DEMO_DEPARTMENT || 'College of Computing Sciences').trim();
if (!COLLEGE_OPTIONS.includes(department)) {
  throw new Error(`Invalid DEMO_DEPARTMENT. Choose one of: ${COLLEGE_OPTIONS.join(' | ')}`);
}
const programs = collegePrograms(department);
const program = String(process.env.DEMO_STUDENT_PROGRAM || programs[0] || '').trim();
if (!programs.includes(program)) {
  throw new Error(`Invalid DEMO_STUDENT_PROGRAM for ${department}. Available: ${programs.join(' | ')}`);
}

const password = String(process.env.DEMO_PASSWORD || '');
if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
  throw new Error('Set DEMO_PASSWORD in .env to a unique 12–72-byte password.');
}

const demo = [
  { role: 'counselor', name: 'MindTrack Demo Counselor', email: 'counselor@mindtrack.test', userNumber: 'DEMO-COUNSELOR-001' },
  { role: 'teaching', name: 'MindTrack Demo Teaching', email: 'teaching@mindtrack.test', userNumber: 'DEMO-TEACHING-001' },
  { role: 'non_teaching', name: 'MindTrack Demo Non-teaching', email: 'nonteaching@mindtrack.test', userNumber: 'DEMO-NONTEACHING-001' },
  { role: 'student', name: 'MindTrack Demo Student', email: 'student@mindtrack.test', userNumber: 'DEMO-STUDENT-001', program },
];

try {
  const hash = await bcrypt.hash(password, 12);
  const created = await transaction(async (conn) => {
    // Stop without touching any existing accounts or counselor assignment.
    const emails = demo.map(({ email }) => email);
    const placeholders = emails.map(() => '?').join(',');
    const [existingAccounts] = await conn.execute(
      `SELECT email FROM accounts WHERE email IN (${placeholders})`, emails
    );
    if (existingAccounts.length) {
      throw new Error(`One or more demo accounts already exist (${existingAccounts.map(x => x.email).join(', ')}). No accounts were overwritten.`);
    }
    const [[existingCounselor] = []] = await conn.execute(
      'SELECT counselor_id FROM counselor_assignments WHERE active_department = ?',
      [department.toLowerCase()]
    );
    if (existingCounselor) {
      throw new Error(`There is already an active counselor for ${department}. Choose a different DEMO_DEPARTMENT or use a fresh local test database.`);
    }

    let counselorId = '';
    const now = new Date().toISOString();
    for (const account of demo) {
      const id = randomUUID();
      const isStudent = account.role === 'student';
      await conn.execute(
        "INSERT INTO accounts (id,email,password_hash,role,email_verified_at,approval_status) VALUES (?,?,?,?,NOW(3),'Approved')",
        [id, account.email, hash, account.role]
      );
      await saveDoc(conn, 'profiles', id, {
        name: account.name,
        email: account.email,
        role: account.role,
        department,
        program: account.program || '',
        userNumber: account.userNumber,
        gender: 'Female',
        active: true,
        disabled: false,
        approvalStatus: 'Approved',
        approvedAt: now,
        assignedCounselorId: isStudent ? counselorId : '',
        assignedCounselorName: isStudent ? 'MindTrack Demo Counselor' : '',
        assignedCounselorDepartment: isStudent ? department : '',
        createdAt: now,
        updatedAt: now,
      });
      await saveDoc(conn, 'privateProfiles', id, {
        phoneNumber: '09170000000',
        address: 'Local development demo account',
        facebookAccount: '',
        contactPersonName: isStudent ? 'Demo Emergency Contact' : '',
        contactPersonPhone: isStudent ? '09180000000' : '',
        updatedAt: now,
      });

      if (account.role === 'counselor') {
        counselorId = id;
        await conn.execute(
          'INSERT INTO counselor_assignments (counselor_id,department,active_department,active) VALUES (?,?,?,1)',
          [id, department, department.toLowerCase()]
        );
        await saveDoc(conn, 'counselorDirectory', id, {
          counselorId: id,
          name: account.name,
          email: account.email,
          department,
          active: true,
          approvedAt: now,
          updatedAt: now,
        });
      }
    }
    return demo.map(({ role, email }) => `${role}: ${email}`);
  });

  console.log('Local MindTrack demo accounts created (already verified and approved):');
  console.log(created.join('\n'));
  console.log(`Student program: ${program}`);
  console.log('Use the DEMO_PASSWORD you configured in .env to sign in to each demo account.');
  console.log('These addresses are LOCAL demo identities only. Do not deploy or use with real counseling data.');
} finally {
  await pool.end();
}
