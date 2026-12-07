// ONE-TIME ADDITIVE STAGING MIGRATION. Does not delete/change account rows.
import { pool } from '../server/db.js';

if (process.env.RAILWAY_ENVIRONMENT_NAME !== 'staging' ||
    process.env.MINDTRACK_REJECTION_MIGRATE_CONFIRM !== 'MIGRATE_STAGING_ACCOUNT_REJECTION') {
  console.error('Refusing migration: staging-only explicit confirmation is required.');
  process.exit(1);
}
const databaseUri = process.env.DATABASE_URL || '';
let host = '';
try { host = new URL(databaseUri).hostname; } catch {}
if (!host.endsWith('.railway.internal')) {
  console.error('Refusing migration: DATABASE_URL must point to internal staging Railway MySQL.');
  process.exit(1);
}
try {
  const [[column]] = await pool.query("SHOW COLUMNS FROM accounts LIKE 'approval_status'");
  if (!column) throw new Error('accounts.approval_status column missing.');
  const type = String(column.Type || '').toLowerCase();
  if (type.includes("'rejected'")) {
    console.info('Staging accounts already support Rejected; no schema change required.');
  } else if (type !== "enum('pending approval','approved')") {
    throw new Error(`Unexpected approval_status enum: ${column.Type}. Refusing to change schema.`);
  } else {
    await pool.query("ALTER TABLE accounts MODIFY COLUMN approval_status ENUM('Pending approval','Approved','Rejected') NOT NULL DEFAULT 'Pending approval'");
    console.info('SUCCESS: Staging accounts.approval_status now supports Rejected. Existing account records preserved.');
  }
} catch (error) {
  console.error('Staging rejection migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
