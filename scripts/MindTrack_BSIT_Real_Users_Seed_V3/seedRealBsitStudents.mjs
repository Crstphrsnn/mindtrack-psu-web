// MindTrack - admin-provisioned REAL BSIT student accounts.
// Run only if you are authorized to create these accounts.
// Temporary password is read from .env and is NEVER hardcoded here.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool, transaction, saveDoc } from '../server/db.js';

const CONFIRM = 'SEED_REAL_BSIT_STUDENTS';
const confirmValue = String(process.env.MINDTRACK_REAL_STUDENT_SEED_CONFIRM || '');
const tempPassword = String(process.env.MINDTRACK_REAL_STUDENT_TEMP_PASSWORD || '');

if (confirmValue !== CONFIRM) {
  throw new Error(`Refusing to seed real student accounts. Set MINDTRACK_REAL_STUDENT_SEED_CONFIRM=${CONFIRM} in .env first.`);
}
if (Buffer.byteLength(tempPassword, 'utf8') < 12 || Buffer.byteLength(tempPassword, 'utf8') > 72) {
  throw new Error('MINDTRACK_REAL_STUDENT_TEMP_PASSWORD must be 12-72 bytes. Use one strong temporary password and tell students to reset it after first login.');
}

const department = 'College of Computing Sciences';
const program = 'Bachelor of Science in Information Technology';

const students = [
  {
    name: 'DELA CRUZ, ANDREA', email: '23ln5021_ms@psu.edu.ph', userNumber: '23LN5021', gender: 'Female',
    phoneNumber: '09353976517', address: 'Pangascasan, Bugallon, Pangasinan',
    contactPersonName: 'Salve Dela Cruz', contactPersonPhone: '09457632855',
  },
  {
    name: 'MANANGAN, ADRIAN ROMEO D.', email: '23ln5536_ms@psu.edu.ph', userNumber: '23LN5536', gender: 'Male',
    phoneNumber: '09516777902', address: 'Namolan West, Lingayen, Pangasinan',
    contactPersonName: 'Billy Manangan', contactPersonPhone: '0910048563', // INVALID: user must correct to 11 digits before running.
  },
  {
    name: 'OVIDO, MARIELLA H.', email: '21ln1771_ms@psu.edu.ph', userNumber: '21LN1771', gender: 'Female',
    phoneNumber: '09193728478', address: 'Namolan Toc-Toc, Lingayen, Pangasinan',
    contactPersonName: 'Marietta Ovido', contactPersonPhone: '09617535781',
  },
  {
    name: 'MARAVILLA, KENT WINSLEY R.', email: '23ln5563_ms@psu.edu.ph', userNumber: '23LN5563', gender: 'Male',
    phoneNumber: '09664015693', address: 'Umangan, Mangatarem, Pangasinan',
    contactPersonName: 'Hennessy', contactPersonPhone: '09618198970',
  },
  {
    name: 'SORIANO, MICA DANIELLE R.', email: '23ln5315_ms@psu.edu.ph', userNumber: '23LN5315', gender: 'Female',
    phoneNumber: '09602608503', address: 'Pogomboa, Aguilar, Pangasinan',
    // User supplied these two fields in reversed label order; normalized here.
    contactPersonName: 'Cynthia Soriano', contactPersonPhone: '09465054069',
  },
  {
    name: 'SABAL, JENELLE M.', email: '23ln5455_ms@psu.edu.ph', userNumber: '23LN5455', gender: 'Female',
    phoneNumber: '09501230825', address: 'Poblacion, Lingayen, Pangasinan',
    contactPersonName: 'Melinda', contactPersonPhone: '09464327575',
  },
  {
    name: 'ESGUERRA, MICHAEL P.', email: '22ln4111_ms@psu.edu.ph', userNumber: '22LN4111', gender: 'Male',
    phoneNumber: '09551867298', address: '310 Estrellas Road, Zone 7',
    // The user supplied a phone number in the Emergency Contact Person field. Keep blank until the actual person's name is confirmed.
    contactPersonName: '', contactPersonPhone: '09458039537',
  },
  {
    name: 'FLORES, JENNY S.', email: '23ln5205_ms@psu.edu.ph', userNumber: '23LN5205', gender: 'Female',
    phoneNumber: '09931638210', address: 'Bugallon, Pangasinan',
    contactPersonName: 'Josielyn', contactPersonPhone: '09102053062',
  },
  {
    name: 'GRADO, MARY', email: '23ln5330_ms@psu.edu.ph', userNumber: '23LN5330', gender: 'Female',
    phoneNumber: '09150072406', address: 'Cabayaoasan, Bugallon, Pangasinan',
    contactPersonName: 'Lovely Delos Santos', contactPersonPhone: '09544235272',
  },
  {
    name: 'PERALTA, KRISTINE MAE M.', email: '23ln5686_ms@psu.edu.ph', userNumber: '23LN5686', gender: 'Female',
    phoneNumber: '09467584659', address: 'San Pascual, Burgos, Pangasinan',
    contactPersonName: 'Elpidio Peralta', contactPersonPhone: '09467455606',
  },
];

const phoneRx = /^09\d{9}$/;
const emailRx = /^\d{2}ln[a-z0-9]+_ms@psu\.edu\.ph$/i;
function validateStudent(s) {
  const errors = [];
  if (!s.name || !s.userNumber) errors.push('missing name or student number');
  if (!emailRx.test(s.email)) errors.push('invalid PSU student email format');
  if (!['Male', 'Female'].includes(s.gender)) errors.push('invalid sex value');
  if (!phoneRx.test(s.phoneNumber)) errors.push(`invalid phone number ${s.phoneNumber}`);
  if (!phoneRx.test(s.contactPersonPhone)) errors.push(`invalid emergency contact number ${s.contactPersonPhone}`);
  if (s.contactPersonPhone === s.phoneNumber) errors.push('emergency contact must be different from student phone');
  if (!s.address || !s.contactPersonName) errors.push('missing address or emergency contact person');
  return errors;
}

const validated = students.map(s => ({ student: s, errors: validateStudent(s) }));
const validStudents = validated.filter(x => x.errors.length === 0).map(x => x.student);
const invalidStudents = validated.filter(x => x.errors.length > 0);

if (invalidStudents.length) {
  console.warn('\nSome records are incomplete/invalid and will be SKIPPED. No data will be guessed:');
  for (const x of invalidStudents) console.warn(`- ${x.student.email}: ${x.errors.join('; ')}`);
}
if (!validStudents.length) {
  throw new Error('No valid student records are available to seed.');
}

try {
  const passwordHash = await bcrypt.hash(tempPassword, 12);
  const result = await transaction(async (conn) => {
    // Auto-detect the active counselor currently assigned to CCS.
    const [[assignment] = []] = await conn.execute(
      `SELECT ca.counselor_id, d.data
       FROM counselor_assignments ca
       LEFT JOIN documents d ON d.collection='counselorDirectory' AND d.id=ca.counselor_id
       WHERE ca.active=1 AND ca.active_department=?
       LIMIT 1 FOR UPDATE`,
      [department.toLowerCase()]
    );
    if (!assignment?.counselor_id) {
      throw new Error(`No active counselor is assigned to ${department}. Approve/assign a CCS counselor first.`);
    }
    const directory = typeof assignment.data === 'string' ? JSON.parse(assignment.data) : (assignment.data || {});
    const counselorId = assignment.counselor_id;
    const counselorName = String(directory.name || '').trim();
    if (!counselorName) throw new Error('The active CCS counselor has no counselorDirectory name. Fix the counselor profile first.');

    const now = new Date().toISOString();
    const created = [];
    const skipped = [];

    for (const s of validStudents) {
      const [[existing] = []] = await conn.execute('SELECT id,email,role FROM accounts WHERE email=? FOR UPDATE', [s.email.toLowerCase()]);
      if (existing) {
        skipped.push(`${s.email} (already exists as ${existing.role})`);
        continue;
      }

      const id = randomUUID();
      // Admin-provisioned account: verified and approved so the temporary password can be used immediately.
      await conn.execute(
        `INSERT INTO accounts (id,email,password_hash,role,email_verified_at,approval_status,disabled)
         VALUES (?,?,?,'student',NOW(3),'Approved',0)`,
        [id, s.email.toLowerCase(), passwordHash]
      );

      await saveDoc(conn, 'profiles', id, {
        name: s.name,
        email: s.email.toLowerCase(),
        role: 'student',
        department,
        program,
        assignedCounselorId: counselorId,
        assignedCounselorName: counselorName,
        assignedCounselorDepartment: department,
        userNumber: s.userNumber,
        gender: s.gender,
        active: true,
        disabled: false,
        approvalStatus: 'Approved',
        approvedAt: now,
        provisionedByAdmin: true,
        createdAt: now,
        updatedAt: now,
      });

      await saveDoc(conn, 'privateProfiles', id, {
        phoneNumber: s.phoneNumber,
        address: s.address,
        facebookAccount: '',
        contactPersonName: s.contactPersonName,
        contactPersonPhone: s.contactPersonPhone,
        updatedAt: now,
      });

      // Do NOT create a fake privacy-consent record. Admin provisioning is recorded above instead.
      created.push(`${s.userNumber} | ${s.email}`);
    }

    return { created, skipped, counselorName, invalidStudents };
  });

  console.log('\nMindTrack real BSIT provisioning complete.');
  console.log(`Assigned CCS counselor: ${result.counselorName}`);
  console.log(`Created: ${result.created.length}`);
  for (const x of result.created) console.log(`  + ${x}`);
  console.log(`Skipped existing: ${result.skipped.length}`);
  for (const x of result.skipped) console.log(`  = ${x}`);
  console.log(`Skipped invalid/incomplete: ${invalidStudents.length}`);
  for (const x of invalidStudents) console.log(`  ! ${x.student.email}: ${x.errors.join('; ')}`);
  console.log('\nAll newly created students use MINDTRACK_REAL_STUDENT_TEMP_PASSWORD.');
  console.log('Tell each student to reset/change the temporary password after first login.');
} finally {
  await pool.end();
}
