// Only run on a verified, backed-up database containing authorized test records.
// No dotenv import: requires explicit URL, never silently picks up a local .env.
import { planCaseReset } from './caseResetPlanV61.mjs';
const args=process.argv.slice(2);
const allowed=['--dry-run','--apply','--include-walkins','--backup-confirmed','--confirm=RESET-AUTHORIZED-TEST-CASES'];
const expectHost=args.find(a=>a.startsWith('--expect-host='))?.slice(14);
const apply=args.includes('--apply');
if (args.some(a=>!allowed.includes(a)&&!a.startsWith('--expect-host=')) || (apply&&args.includes('--dry-run'))) {console.error('Invalid arguments.');process.exit(2);}
let url;
try { url=new URL(process.env.MINDTRACK_RESET_DATABASE_URL || ''); } catch { console.error('Set MINDTRACK_RESET_DATABASE_URL explicitly to the old Railway MySQL public URL. No .env fallback.');process.exit(2); }
if(url.protocol!=='mysql:' || !url.hostname || !url.username || !url.pathname.slice(1) || !expectHost || expectHost!==url.hostname) { console.error('Expected database host must match the explicit mysql:// URL.');process.exit(2); }
if(apply && (!args.includes('--backup-confirmed') || !args.includes('--confirm=RESET-AUTHORIZED-TEST-CASES'))) { console.error('Apply requires a verified backup, authorized test data, a maintenance window and the explicit confirmation flags.');process.exit(2); }
const {default:mysql}=await import('mysql2/promise');
let conn;
try {
  conn=await mysql.createConnection({host:url.hostname,port:Number(url.port||3306),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),database:decodeURIComponent(url.pathname.slice(1)),timezone:'Z',connectTimeout:10000,...(process.env.MINDTRACK_RESET_DB_SSL==='true'?{ssl:{rejectUnauthorized:true}}:{})});
  await conn.query(apply?'START TRANSACTION':'START TRANSACTION READ ONLY');
  const [[identity]]=await conn.query('SELECT DATABASE() AS db');
  console.log(`Target: ${url.hostname}:${url.port||3306}/${identity.db} (${apply?'APPLY':'DRY RUN'})`);
  const [counts]=await conn.query('SELECT collection,COUNT(*) AS total FROM documents GROUP BY collection ORDER BY collection');
  const [accounts]=await conn.query('SELECT role,COUNT(*) AS total FROM accounts GROUP BY role ORDER BY role');
  const [[assignments]]=await conn.query('SELECT COUNT(*) AS total FROM counselor_assignments');
  const [[eligible]]=await conn.query("SELECT COUNT(*) AS total FROM accounts WHERE role='student' AND approval_status='Approved' AND disabled=0 AND email_verified_at IS NOT NULL");
  const [references]=await conn.query(`SELECT collection,id,
    JSON_UNQUOTE(JSON_EXTRACT(data,'$.sourceType')) AS sourceType,
    JSON_UNQUOTE(JSON_EXTRACT(data,'$.sourceId')) AS sourceId,
    JSON_UNQUOTE(JSON_EXTRACT(data,'$.consultationId')) AS consultationId,
    JSON_UNQUOTE(JSON_EXTRACT(data,'$.notificationId')) AS notificationId,
    JSON_UNQUOTE(JSON_EXTRACT(data,'$.status')) AS status
    FROM documents WHERE collection IN ('assessments','consultations','referrals','individualInventory','transferRequests','notifications','notificationEmailOutbox')`);
  const plan=planCaseReset({references,includeWalkIns:args.includes('--include-walkins')});
  console.log('All document collection counts (no personal records):'); console.table(counts);
  console.log('Preserve accounts by role:'); console.table(accounts);
  console.log('Preserve counselor assignments:',assignments.total);
  console.log('Reset these collections:',plan.collections.join(', '));
  console.log('Recreate eligible assessment locks:',eligible.total);
  console.log('Remove linked pending transfers:',plan.pendingTransfers.length,'case notifications:',plan.notificationIds.length,'linked mail jobs:',plan.outboxIds.length);
  if(!apply) {await conn.rollback();console.log('DRY RUN ONLY — no data changed.');}
  else {
    async function deleteIds(collection,ids){for(let i=0;i<ids.length;i+=200){const chunk=ids.slice(i,i+200);await conn.execute(`DELETE FROM documents WHERE collection=? AND id IN (${chunk.map(()=>'?').join(',')})`,[collection,...chunk]);}}
    await deleteIds('notificationEmailOutbox',plan.outboxIds);
    await deleteIds('notifications',plan.notificationIds);
    await deleteIds('transferRequests',plan.pendingTransfers);
    await conn.execute(`DELETE FROM documents WHERE collection IN (${plan.collections.map(()=>'?').join(',')})`,plan.collections);
    // An approved student needs an Eligible lock to submit a new assessment.
    const now=new Date().toISOString();
    await conn.execute(`INSERT INTO documents (collection,id,data)
      SELECT 'assessmentLocks',id,JSON_OBJECT('ownerId',id,'status','Eligible','latestAssessmentId','','earlyReassessmentAllowed',CAST('false' AS JSON),'createdAt',?,'updatedAt',?)
      FROM accounts WHERE role='student' AND approval_status='Approved' AND disabled=0 AND email_verified_at IS NOT NULL`,[now,now]);
    const shouldBeEmpty=plan.collections.filter(c=>c!=='assessmentLocks');
    const [[remaining]]=await conn.execute(`SELECT COUNT(*) AS total FROM documents WHERE collection IN (${shouldBeEmpty.map(()=>'?').join(',')})`,shouldBeEmpty);
    const [afterAccounts]=await conn.query('SELECT role,COUNT(*) AS total FROM accounts GROUP BY role ORDER BY role');
    const [[afterAssignments]]=await conn.query('SELECT COUNT(*) AS total FROM counselor_assignments');
    const [[locks]]=await conn.query("SELECT COUNT(*) AS total FROM documents WHERE collection='assessmentLocks'");
    if(Number(remaining.total)!==0||JSON.stringify(accounts)!==JSON.stringify(afterAccounts)||Number(afterAssignments.total)!==Number(assignments.total)||Number(locks.total)!==Number(eligible.total)) throw new Error('RESET_VERIFICATION_FAILED');
    await conn.commit();console.log('COMMITTED: selected cases zero; eligible locks rebuilt; account and assignment counts unchanged.');
  }
} catch(error) {if(conn) await conn.rollback().catch(()=>{});console.error('Reset failed; transaction rolled back if open. Code:',error.code||error.name||'unknown');process.exitCode=1;}
finally{if(conn)await conn.end().catch(()=>{});}
