import { pool, transaction, row, saveDoc } from './db.js';
import { emailConfigured, sendConfiguredEmail, publicActionUrl, safeEmailFailure } from './emailDelivery.mjs';
import { REJECTION_OUTBOX, processRejectionEmail } from './accountRejectionV25.mjs';

// Registration decision notices are transactional account emails, not optional reminders.
export async function deliverPendingRejectionEmails() {
  if (!emailConfigured()) return;
  const now = Date.now();
  const [rows] = await pool.execute(`SELECT id FROM documents WHERE collection=? AND (
    (JSON_UNQUOTE(JSON_EXTRACT(data,'$.state'))='pending' AND CAST(JSON_UNQUOTE(JSON_EXTRACT(data,'$.nextAttemptAt')) AS UNSIGNED)<=?) OR
    (JSON_UNQUOTE(JSON_EXTRACT(data,'$.state'))='sending' AND CAST(JSON_UNQUOTE(JSON_EXTRACT(data,'$.leaseUntil')) AS UNSIGNED)<?)) ORDER BY updated_at LIMIT 15`, [REJECTION_OUTBOX,now,now]);
  for (const item of rows) await processRejectionEmail(item.id, {
    transaction,row,saveDoc,deliver:sendConfiguredEmail,baseUrl:publicActionUrl,
    readAccount:async id => { const [[account] = []] = await pool.execute('SELECT approval_status,disabled FROM accounts WHERE id=?',[id]); return account; },
    logFailure:error=>console.error('MindTrack rejection-email delivery failed:',JSON.stringify(safeEmailFailure(error)))
  });
}
export function startAccountRejectionEmailWorker() {
  let running=false;
  const flush=async()=>{
    if(running) return;
    running=true;
    try { await deliverPendingRejectionEmails(); }
    catch(error) { console.error('MindTrack rejection-email worker:',error?.code || error?.name || 'unknown'); }
    finally { running=false; }
  };
  const timer=setInterval(()=>void flush(),30_000);
  timer.unref?.();
  void flush();
  return ()=>clearInterval(timer);
}
