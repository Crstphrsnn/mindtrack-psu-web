// Read-only CCS diagnostic. Prints aggregate counts only; no clinical fields,
// names, email addresses, credentials or identifiers leave this process.
import { pool } from '../server/db.js';
import { isSeededDemoCounselor, replacementCaseDisposition } from '../server/demoCounselorReplacementV55.mjs';
const department = 'College of Computing Sciences';
let conn;
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
try {
  if (process.env.RAILWAY_ENVIRONMENT_NAME !== 'staging') throw Object.assign(new Error(),{code:'STAGING_REQUIRED'});
  conn = await pool.getConnection();
  await conn.query('START TRANSACTION READ ONLY');
  const [assignments] = await conn.execute(`SELECT ca.counselor_id,a.role,a.email,
    JSON_OBJECT('role',JSON_EXTRACT(p.data,'$.role'),'name',JSON_EXTRACT(p.data,'$.name'),
      'email',JSON_EXTRACT(p.data,'$.email'),'userNumber',JSON_EXTRACT(p.data,'$.userNumber'),
      'department',JSON_EXTRACT(p.data,'$.department')) AS profile
    FROM counselor_assignments ca JOIN accounts a ON a.id=ca.counselor_id
    LEFT JOIN documents p ON p.collection='profiles' AND p.id=ca.counselor_id
    WHERE ca.active=1 AND LOWER(TRIM(ca.active_department))=LOWER(?)`,[department]);
  const result={department,activeAssignments:assignments.length,recognizedDemo: false};
  if(assignments.length===1 && isSeededDemoCounselor(assignments[0],parse(assignments[0].profile))){
    result.recognizedDemo=true;
    const oldId=assignments[0].counselor_id;
    const [profiles]=await conn.execute(`SELECT id FROM documents WHERE collection='profiles' AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.assignedCounselorId'))=?`,[oldId]);
    const owners=new Set(profiles.map(p=>p.id));
    const [cases]=await conn.execute(`SELECT collection,JSON_OBJECT(
      'ownerId',JSON_EXTRACT(data,'$.ownerId'),'status',JSON_EXTRACT(data,'$.status'),
      'reviewed',JSON_EXTRACT(data,'$.reviewed'),'department',JSON_EXTRACT(data,'$.department'),
      'assignedCounselorDepartment',JSON_EXTRACT(data,'$.assignedCounselorDepartment')) AS routing
      FROM documents WHERE collection IN ('assessments','consultations','referrals')
      AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.assignedCounselorId'))=?`,[oldId]);
    result.assignedProfiles=owners.size;
    result.cases=Object.fromEntries(['assessments','consultations','referrals'].map(c=>[c,{handover:0,preserve:0,conflict:0}]));
    for(const record of cases) result.cases[record.collection][replacementCaseDisposition(record.collection,parse(record.routing),owners,department)]++;
    const [[pending]]=await conn.execute(`SELECT COUNT(*) AS count FROM documents WHERE collection='transferRequests'
      AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.status'))='Pending approval'
      AND (JSON_UNQUOTE(JSON_EXTRACT(data,'$.requestedById'))=? OR JSON_UNQUOTE(JSON_EXTRACT(data,'$.targetCounselorId'))=?)`,[oldId,oldId]);
    result.pendingTransfers=Number(pending.count);
    result.note='Case-routing diagnostic only; final approval also validates identity, directory and booking conflicts.';
  }
  console.log(JSON.stringify(result,null,2));
} catch(error) {
  console.error('CCS diagnostic failed:',error?.code || error?.name || 'unknown');
  process.exitCode=1;
} finally {
  if(conn){try{await conn.rollback();}finally{conn.release();}}
  await pool.end();
}
