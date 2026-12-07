// Read-only diagnostic: prints aggregate counts, never account names, emails, IDs or credentials.
import { pool } from '../server/db.js';
import { listActiveAdminAccounts } from '../server/accountApprovalV24.mjs';
try {
  const { rows, issues } = await listActiveAdminAccounts(pool);
  const [[column]] = await pool.query("SHOW COLUMNS FROM accounts LIKE 'approval_status'");
  const [[drift]] = await pool.query(`SELECT COUNT(*) AS count FROM documents d JOIN accounts a ON a.id=d.id
    WHERE d.collection='profiles' AND JSON_UNQUOTE(JSON_EXTRACT(d.data,'$.id')) IS NOT NULL
      AND JSON_UNQUOTE(JSON_EXTRACT(d.data,'$.id')) <> a.id`);
  const pending = rows.filter(a => a.approvalStatus === 'Pending approval');
  console.log(JSON.stringify({
    pendingVerified: pending.filter(a=>a.emailVerified).length,
    pendingUnverified: pending.filter(a=>!a.emailVerified).length,
    approved: rows.filter(a=>a.approvalStatus === 'Approved').length,
    ...issues, embeddedProfileIdMismatch: Number(drift?.count || 0),
    rejectionSchemaSupported: String(column?.Type || '').toLowerCase().includes("'rejected'"),
  },null,2));
} catch (error) {
  console.error('Account integrity diagnostic failed:', error?.code || error?.name || 'unknown');
  process.exitCode = 1;
} finally { await pool.end(); }
