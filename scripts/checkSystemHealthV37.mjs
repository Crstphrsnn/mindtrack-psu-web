// Run from a trusted application service/host with database access. No DB changes.
import { pool } from '../server/db.js';
import { inspectSystemHealth } from '../server/systemHealthV37.mjs';
try {
  const details = process.argv.includes('--details');
  if (details) console.error('OPERATOR ONLY: This output includes internal record IDs. Do not share it publicly or use a name match to repair records.');
  const report = await inspectSystemHealth(pool,{details});
  console.log(JSON.stringify(report,null,2));
  if (!report.accounts.rejectionSchemaSupported || report.accounts.orphanProfiles || report.accounts.missingProfile || report.accounts.identityMismatch || report.accounts.embeddedProfileIdMismatch || !report.email.configured || !report.email.publicUrlValid) {
    console.error('Review required. No database records were changed. Provider configuration does not prove email delivery.');
    process.exitCode=2;
  }
} catch (error) {
  console.error('System health check failed:', error?.code || error?.name || 'unknown');
  process.exitCode=1;
} finally { await pool.end(); }
