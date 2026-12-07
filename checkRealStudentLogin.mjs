import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './server/db.js';

const email = '23ln5021_ms@psu.edu.ph';
const password = String(process.env.MINDTRACK_REAL_STUDENT_TEMP_PASSWORD || '');

if (!password) {
  throw new Error('MINDTRACK_REAL_STUDENT_TEMP_PASSWORD is missing from .env');
}

async function testRemote(label, url) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
      redirect: 'manual',
    });
    let body = {};
    try { body = await response.json(); } catch {}
    console.log(`\n[${label}] HTTP ${response.status}`);
    console.log('code:', body?.code || body?.error?.code || '(none)');
    console.log('message:', body?.message || body?.error?.message || body?.error || '(none)');
    return response.status;
  } catch (error) {
    console.log(`\n[${label}] REQUEST FAILED`);
    console.log(error?.message || String(error));
    return null;
  }
}

try {
  const [[account] = []] = await pool.execute(
    `SELECT id,email,role,email_verified_at,approval_status,disabled,password_hash
     FROM accounts WHERE email=? LIMIT 1`,
    [email]
  );

  console.log('=== LOCAL .env DATABASE CHECK ===');
  if (!account) {
    console.log('Account found: NO');
  } else {
    console.log('Account found: YES');
    console.log('Email:', account.email);
    console.log('Role:', account.role);
    console.log('Verified:', Boolean(account.email_verified_at));
    console.log('Approval:', account.approval_status);
    console.log('Disabled:', Boolean(account.disabled));
    console.log('Password matches .env temp password:', await bcrypt.compare(password, account.password_hash));
  }

  await testRemote('VERCEL / CURRENT WEB', 'https://mindtrack-web-xi.vercel.app/api/auth/login');
  await testRemote('RAILWAY STAGING', 'https://mindtrack-psu-web-staging.up.railway.app/api/auth/login');
  await testRemote('RAILWAY PRODUCTION', 'https://mindtrack-psu-web-production.up.railway.app/api/auth/login');

  console.log('\n=== INTERPRETATION ===');
  console.log('Local YES + password true, but remote 401 => accounts were seeded into a different DB/environment than that remote backend.');
  console.log('Staging 200 but Vercel not 200 => Vercel API rewrite/origin is wrong.');
  console.log('Vercel 200 => credentials are accepted by the live web backend; browser/cache/session is the next thing to check.');
} finally {
  await pool.end();
}
