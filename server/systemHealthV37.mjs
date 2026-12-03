import { APPROVAL_OUTBOX } from './accountApprovalEmailV56.mjs';
import { ACTIVE_ACCOUNT_ROWS_SQL, ORPHAN_PROFILE_COUNT_SQL, projectActiveAccountRows, profileIdentityIssue } from './accountApprovalV24.mjs';
import { REJECTION_OUTBOX } from './accountRejectionV25.mjs';
import { EMAIL_OUTBOX_COLLECTION } from './notificationEmailPlan.mjs';
import { emailConfigured, emailProvider, publicActionUrl } from './emailDelivery.mjs';

const STATES = ['pending','sending','sent','cancelled'];
const OUTBOXES = [REJECTION_OUTBOX, EMAIL_OUTBOX_COLLECTION, APPROVAL_OUTBOX];
// This report is strictly read-only. Default output never contains identities or clinical data.
export async function inspectSystemHealth(conn, { env=process.env, details=false }={}) {
  const [accounts] = await conn.execute(ACTIVE_ACCOUNT_ROWS_SQL);
  const [[orphans]] = await conn.execute(ORPHAN_PROFILE_COUNT_SQL);
  const {rows,issues} = projectActiveAccountRows(accounts,orphans?.count);
  const [[schema]] = await conn.execute("SHOW COLUMNS FROM accounts LIKE 'approval_status'");
  const [[drift]] = await conn.execute(`SELECT COUNT(*) AS count FROM documents d JOIN accounts a ON a.id=d.id
    WHERE d.collection='profiles' AND JSON_UNQUOTE(JSON_EXTRACT(d.data,'$.id')) IS NOT NULL
      AND JSON_UNQUOTE(JSON_EXTRACT(d.data,'$.id')) <> a.id`);
  const [queueRows] = await conn.execute(`SELECT collection, CASE JSON_UNQUOTE(JSON_EXTRACT(data,'$.state'))
      WHEN 'pending' THEN 'pending' WHEN 'sending' THEN 'sending' WHEN 'sent' THEN 'sent'
      WHEN 'cancelled' THEN 'cancelled' ELSE 'unknown' END AS state, COUNT(*) AS count
    FROM documents WHERE collection IN (?,?,?) GROUP BY collection,state`, OUTBOXES);
  const outboxes = Object.fromEntries(OUTBOXES.map(name=>[name,{pending:0,sending:0,sent:0,cancelled:0,unknown:0}]));
  for (const item of queueRows) {
    if (!OUTBOXES.includes(item.collection)) continue;
    const state = STATES.includes(item.state) ? item.state : 'unknown';
    outboxes[item.collection][state] += Number(item.count)||0;
  }
  let publicUrlValid = false;
  try { publicActionUrl(env); publicUrlValid = true; } catch { /* invalid configuration; no raw URL is printed */ }
  const provider = emailProvider(env);
  const report = {
    accounts: {approved:rows.filter(a=>a.approvalStatus==='Approved').length,
      pendingVerified:rows.filter(a=>a.approvalStatus==='Pending approval' && a.emailVerified).length,
      pendingUnverified:rows.filter(a=>a.approvalStatus==='Pending approval' && !a.emailVerified).length,
      ...issues, embeddedProfileIdMismatch:Number(drift?.count)||0,
      rejectionSchemaSupported:String(schema?.Type||'').toLowerCase().includes("'rejected'")},
    email: {provider:['gmail','brevo','smtp','none'].includes(provider)?provider:'unsupported',
      configured:emailConfigured(env),publicUrlValid,
      optionalNotificationEmailEnabled:env.MINDTRACK_EMAIL_NOTIFICATIONS_ENABLED!=='false',outboxes},
    readOnly:true
  };
  if (details) {
    // Opt-in operator-only opaque identifiers. Never show name, email, notes or credentials.
    const [orphanRows] = await conn.execute("SELECT d.id FROM documents d LEFT JOIN accounts a ON a.id=d.id WHERE d.collection='profiles' AND a.id IS NULL ORDER BY d.id");
    const accountIssues = [];
    for (const account of accounts) {
      let profile = null;
      if (account.profile_id) { try { profile = typeof account.profile_data==='string' ? JSON.parse(account.profile_data) : account.profile_data; } catch {} }
      const issue = profileIdentityIssue(account,profile);
      if (issue) accountIssues.push({id:String(account.account_id),issue});
    }
    report.operatorOnly = {orphanProfileIds:orphanRows.map(r=>String(r.id)),accountIssues};
  }
  return report;
}
