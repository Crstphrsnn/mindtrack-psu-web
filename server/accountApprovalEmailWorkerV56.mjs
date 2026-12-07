import { pool, transaction, row, saveDoc } from './db.js';
import { emailConfigured, sendConfiguredEmail, publicActionUrl, safeEmailFailure } from './emailDelivery.mjs';
import { APPROVAL_OUTBOX, processApprovalEmail } from './accountApprovalEmailV56.mjs';

// Registration decision notices are transactional account emails, not optional reminders.
export async function deliverPendingApprovalEmails() {
  if (!emailConfigured()) return;
  const now = Date.now();
  const [rows] = await pool.execute(`SELECT id FROM documents WHERE collection=? AND (
    (JSON_UNQUOTE(JSON_EXTRACT(data,'$.state'))='pending' AND CAST(JSON_UNQUOTE(JSON_EXTRACT(data,'$.nextAttemptAt')) AS UNSIGNED)<=?) OR
    (JSON_UNQUOTE(JSON_EXTRACT(data,'$.state'))='sending' AND CAST(JSON_UNQUOTE(JSON_EXTRACT(data,'$.leaseUntil')) AS UNSIGNED)<?)) ORDER BY updated_at LIMIT 15`, [APPROVAL_OUTBOX,now,now]);
  for (const item of rows) await processApprovalEmail(item.id, {
    transaction,row,saveDoc,deliver:sendConfiguredEmail,baseUrl:publicActionUrl,
    readAccount:async id => { const [[account] = []] = await pool.execute('SELECT email,role,approval_status,disabled,email_verified_at FROM accounts WHERE id=?',[id]); return account; },
    logFailure:error=>console.error('MindTrack approval-email delivery failed:',JSON.stringify(safeEmailFailure(error)))
  });
}
export function startAccountApprovalEmailWorker() {
  let running=false;
  const flush=async()=>{
    if(running) return;
    running=true;
    try { await deliverPendingApprovalEmails(); }
    catch(error) { console.error('MindTrack approval-email worker:',error?.code || error?.name || 'unknown'); }
    finally { running=false; }
  };
  const timer=setInterval(()=>void flush(),30_000);
  timer.unref?.();
  void flush();
  return ()=>clearInterval(timer);
}
