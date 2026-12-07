import 'dotenv/config';
import { pool } from '../server/db.js';

function parse(value) {
  if (!value) return {};
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return {}; }
  }
  return value;
}

try {
  const [accounts] = await pool.execute(`
    SELECT id, email, role, disabled, approval_status
    FROM accounts
  `);

  const [docs] = await pool.execute(`
    SELECT id, collection, data
    FROM documents
    WHERE collection IN ('profiles','counselorDirectory')
  `);

  const docMap = new Map();

  for (const row of docs) {
    const key = `${row.id}:${row.collection}`;
    docMap.set(key, parse(row.data));
  }

  const matches = accounts.map(a => {
    const profile = docMap.get(`${a.id}:profiles`) || {};
    const directory = docMap.get(`${a.id}:counselorDirectory`) || {};

    return {
      id: a.id,
      email: a.email,
      role: a.role,
      disabled: a.disabled,
      approvalStatus: a.approval_status,
      profileName: profile.name || profile.fullName || '',
      directoryName: directory.name || directory.fullName || '',
      college:
        directory.department ||
        directory.college ||
        profile.department ||
        profile.college ||
        '',
      directoryActive: directory.active
    };
  }).filter(x => {
    const text = JSON.stringify(x).toLowerCase();
    return text.includes('joanna') || text.includes('mangapot');
  });

  console.log('\n=== JOANNA MANGAPOT SEARCH ===');

  if (!matches.length) {
    console.log('NO MATCH FOUND');
  } else {
    console.table(matches);
  }
} finally {
  await pool.end();
}
