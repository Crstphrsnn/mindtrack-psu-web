import 'dotenv/config';
import { pool, transaction, saveDoc } from '../server/db.js';

const CONFIRM = 'ASSIGN_BSIT_TO_JOANNA';

if (process.env.MINDTRACK_ASSIGN_JOANNA_CONFIRM !== CONFIRM) {
  throw new Error(
    `Set MINDTRACK_ASSIGN_JOANNA_CONFIRM=${CONFIRM} in .env first.`
  );
}

const department = 'College of Computing Sciences';

const studentEmails = [
  '23ln5021_ms@psu.edu.ph',
  '21ln1771_ms@psu.edu.ph',
  '23ln5563_ms@psu.edu.ph',
  '23ln5315_ms@psu.edu.ph',
  '23ln5455_ms@psu.edu.ph',
  '23ln5205_ms@psu.edu.ph',
  '23ln5330_ms@psu.edu.ph',
  '23ln5686_ms@psu.edu.ph',
];

function parseData(value) {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value;
}

try {
  const result = await transaction(async (conn) => {
    const [counselorRows] = await conn.execute(
      `SELECT
         ca.counselor_id,
         d.data
       FROM counselor_assignments ca
       JOIN accounts a
         ON a.id = ca.counselor_id
       LEFT JOIN documents d
         ON d.collection = 'counselorDirectory'
        AND d.id = ca.counselor_id
       WHERE ca.active = 1
         AND LOWER(ca.active_department) = LOWER(?)
         AND a.role = 'counselor'
         AND a.disabled = 0
         AND a.approval_status = 'Approved'`,
      [department]
    );

    const matches = counselorRows
      .map((row) => ({
        id: row.counselor_id,
        data: parseData(row.data),
      }))
      .filter((row) => {
        const name = String(row.data?.name || '').toLowerCase();
        return name.includes('joanna') && name.includes('mangapot');
      });

    if (matches.length === 0) {
      const available = counselorRows
        .map((row) => parseData(row.data)?.name)
        .filter(Boolean);

      throw new Error(
        `Joanna Mangapot was not found as an active approved CCS counselor.\n` +
        `Active CCS counselors: ${available.join(', ') || 'none'}`
      );
    }

    if (matches.length > 1) {
      throw new Error(
        'More than one active CCS counselor matched Joanna Mangapot. No changes were made.'
      );
    }

    const counselor = matches[0];
    const counselorId = counselor.id;
    const counselorName = String(counselor.data.name).trim();

    const updated = [];
    const skipped = [];

    for (const email of studentEmails) {
      const [[account] = []] = await conn.execute(
        `SELECT id, email, role
         FROM accounts
         WHERE email = ?
         FOR UPDATE`,
        [email]
      );

      if (!account) {
        skipped.push(`${email} - account not found`);
        continue;
      }

      if (account.role !== 'student') {
        skipped.push(`${email} - account is ${account.role}, not student`);
        continue;
      }

      const [[profileRow] = []] = await conn.execute(
        `SELECT data
         FROM documents
         WHERE collection = 'profiles'
           AND id = ?
         FOR UPDATE`,
        [account.id]
      );

      if (!profileRow) {
        skipped.push(`${email} - profile not found`);
        continue;
      }

      const profile = parseData(profileRow.data);
      const oldCounselor = profile.assignedCounselorName || 'Unassigned';

      await saveDoc(conn, 'profiles', account.id, {
        ...profile,
        assignedCounselorId: counselorId,
        assignedCounselorName: counselorName,
        assignedCounselorDepartment: department,
        updatedAt: new Date().toISOString(),
      });

      updated.push({
        email,
        oldCounselor,
        newCounselor: counselorName,
      });
    }

    return {
      counselorName,
      counselorId,
      updated,
      skipped,
    };
  });

  console.log('\nCCS counselor reassignment completed.');
  console.log(`Counselor: ${result.counselorName}`);
  console.log(`Counselor ID: ${result.counselorId}`);

  console.log(`\nUpdated students: ${result.updated.length}`);
  for (const item of result.updated) {
    console.log(
      `  + ${item.email}: ${item.oldCounselor} -> ${item.newCounselor}`
    );
  }

  console.log(`\nSkipped: ${result.skipped.length}`);
  for (const item of result.skipped) {
    console.log(`  ! ${item}`);
  }
} finally {
  await pool.end();
}
