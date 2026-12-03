// Explicitly confirmed retirement of a seeded demo counselor. Called only inside
// the verified Super Admin approval transaction. Never replaces a real counselor.
import { canonicalCollegeName } from '../src/config/collegeRoster.js';
const fail = (code, message) => { throw Object.assign(new Error(message), {status:409,code}); };
const seededEmail = /^counselor(?:\.(?:cte|chtm|cbpa|cit|ccs|casl))?@mindtrack\.test$/i;
const terminal = s => ['terminated','concluded','completed','cancelled','canceled'].includes(String(s||'').trim().toLowerCase());
const finalizedAssessmentStatuses = new Set(['Counseling is recommended','Counseling is optional','Counseling can be availed voluntarily']);
const sameCollege = (a,b) => Boolean(String(a || '').trim() && String(b || '').trim()) && canonicalCollegeName(a).toLowerCase() === canonicalCollegeName(b).toLowerCase();

// Referrals are routed to the counselor of the referred person's college, not
// the staff referrer's personal counselor. Never infer ownership from names.
export function replacementCaseDisposition(collection, data, owners, department) {
  const historical = terminal(data.status) || (collection === 'assessments' && data.reviewed === true && finalizedAssessmentStatuses.has(data.status));
  if (collection === 'referrals') {
    const routed = [data.department, data.assignedCounselorDepartment].filter(v => String(v || '').trim());
    if (routed.length && routed.every(v => sameCollege(v, department))) return 'handover';
    return historical ? 'preserve' : 'conflict';
  }
  if (owners.has(data.ownerId)) return 'handover';
  return historical ? 'preserve' : 'conflict';
}

const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
export const isSeededDemoCounselor = (account, profile) => account?.role === 'counselor' &&
  seededEmail.test(account.email || '') && profile?.role === 'counselor' &&
  String(profile.email || '').toLowerCase() === String(account.email).toLowerCase() &&
  /^MindTrack Demo Counselor(?: \([A-Z]+\))?$/.test(profile.name || '') &&
  /^(?:DEMO-COUNSELOR-001|STAGING-DEMO-(?:CTE|CHTM|CBPA|CIT|CCS|CASL)-COUNSELOR)$/.test(profile.userNumber || '');

export async function replaceDemoCounselorV55(conn, {oldId, account, profile, actorId, confirmed, row, saveDoc, getAccountById}) {
  const oldAccount = await getAccountById(conn, oldId, true);
  const oldProfile = await row(conn,'profiles',oldId,true);
  const oldDirectory = await row(conn,'counselorDirectory',oldId,true);
  if (!isSeededDemoCounselor(oldAccount,oldProfile?.data) || !oldDirectory?.data?.active || oldDirectory.data.counselorId !== oldId ||
      String(oldDirectory.data.email || "").toLowerCase() !== String(oldAccount.email || "").toLowerCase() ||
      !String(profile.name || "").trim() ||
      canonicalCollegeName(oldProfile.data.department) !== canonicalCollegeName(profile.department) ||
      canonicalCollegeName(oldDirectory.data.department) !== canonicalCollegeName(profile.department) ||
      !/@psu\.edu\.ph$/i.test(account.email || ''))
    fail('counselor/duplicate-office','Another active counselor is already assigned to this college/office. Only a verified seeded demo counselor can be replaced here.');
  if (!confirmed) fail('counselor/demo-replacement-confirmation', 'A seeded demo counselor is assigned to this college. Replace the demo with this verified counselor? Existing assigned cases, correctly routed referrals and bookings will be handed over, and demo sign-in will be disabled.');
  const now = new Date().toISOString(), targetId=account.id;
  // Lock all references to the outgoing assignment; no name-based matching.
  const [raw] = await conn.execute(`SELECT collection,id,data,version FROM documents WHERE collection IN
    ('profiles','assessments','consultations','counselingSessions','counselingScheduleSlots','referrals','individualInventory','transferRequests') AND
    (JSON_UNQUOTE(JSON_EXTRACT(data,'$.assignedCounselorId'))=? OR JSON_UNQUOTE(JSON_EXTRACT(data,'$.counselorId'))=? OR
     JSON_UNQUOTE(JSON_EXTRACT(data,'$.createdById'))=? OR JSON_UNQUOTE(JSON_EXTRACT(data,'$.requestedById'))=? OR
     JSON_UNQUOTE(JSON_EXTRACT(data,'$.targetCounselorId'))=?) ORDER BY collection,id FOR UPDATE`,Array(5).fill(oldId));
  const records = raw.map(r=>({...r,data:parse(r.data),version:Number(r.version)}));
  if (records.some(r=>r.collection==='transferRequests' && r.data.status==='Pending approval' &&
      [r.data.requestedById,r.data.targetCounselorId].includes(oldId)))
    fail('counselor/demo-pending-transfer','Resolve pending transfers involving the demo counselor before replacing it. No records were changed.');
  const assigned = records.filter(r=>r.collection==='profiles' && r.data.assignedCounselorId===oldId);
  const owners = new Set(assigned.map(r=>r.id));
  const dispositions = new Map();
  const conflicts = [];
  for (const r of records) {
    if (!['assessments','consultations','referrals'].includes(r.collection) || r.data.assignedCounselorId !== oldId) continue;
    const disposition = replacementCaseDisposition(r.collection,r.data,owners,profile.department);
    dispositions.set(r,disposition);
    if (disposition === 'conflict') conflicts.push(r.collection);
  }
  if (conflicts.length) {
    const counts = [...new Set(conflicts)].map(c => `${c}: ${conflicts.filter(x=>x===c).length}`).join(', ');
    fail('counselor/demo-case-conflict',`Unresolved active counselor assignment (${counts}). Ask the administrator to review the current student assignment or referral routing. No records were changed.`);
  }
  const cases = new Map(records.filter(r=>r.collection==='consultations' && r.data.assignedCounselorId===oldId && owners.has(r.data.ownerId)).map(r=>[r.id,r.data]));
  const caseIds = new Set(cases.keys());
  const assignment = {assignedCounselorId:targetId,assignedCounselorName:profile.name,assignedCounselorDepartment:profile.department};
  for (const record of records) {
    const {collection:c,id,data:d}=record;
    let next;
    if (c==='profiles' && owners.has(id)) next={...d,...assignment};
    if (['assessments','consultations','referrals'].includes(c) && d.assignedCounselorId===oldId) {
      if (dispositions.get(record) !== 'handover') continue;
      next={...d,...assignment};
    }
    if (c==='counselingSessions' && d.counselorId===oldId && caseIds.has(d.consultationId) && !terminal(d.status) && !terminal(cases.get(d.consultationId).status) && Number(d.sessionNumber || 0) >= Number(cases.get(d.consultationId).lastSessionNumber || cases.get(d.consultationId).sessionNumber || 1))
      next={...d,counselorId:targetId,counselorName:profile.name};
    if (c==='individualInventory' && !d.studentId && (d.assignedCounselorId || d.createdById)===oldId)
      next={...d,assignedCounselorId:targetId}; // preserve original author
    if (c==='counselingScheduleSlots' && d.counselorId===oldId && ['held','booked'].includes(d.state)) {
      if (!caseIds.has(d.consultationId) || !id.startsWith(`${oldId}__`)) fail('counselor/demo-slot-conflict','A demo booking has an inconsistent assignment. Review it before replacing the counselor.');
      const newId=`${targetId}__${id.slice(oldId.length+2)}`;
      const target=await row(conn,c,newId,true);
      if (target && ['held','booked'].includes(target.data.state) && (target.data.ownerId!==d.ownerId || target.data.consultationId!==d.consultationId))
        fail('counselor/demo-slot-conflict','The receiving counselor already has a conflicting booking. No records were changed.');
      await saveDoc(conn,c,newId,{...d,counselorId:targetId,updatedAt:now},target);
      // Schedule slots are reservation indexes, not counseling records. Move the reservation.
      await conn.execute('DELETE FROM documents WHERE collection=? AND id=?',[c,id]);
    }
    if(next) await saveDoc(conn,c,id,{...next,updatedAt:now},record);
  }
  await conn.execute('UPDATE counselor_assignments SET active=0,active_department=NULL WHERE counselor_id=?',[oldId]);
  await conn.execute('UPDATE accounts SET disabled=1 WHERE id=?',[oldId]);
  await conn.execute('DELETE FROM sessions WHERE account_id=?',[oldId]);
  await saveDoc(conn,'profiles',oldId,{...oldProfile.data,disabled:true,active:false,replacedByCounselorId:targetId,replacedByAdminId:actorId,replacedAt:now,updatedAt:now},oldProfile);
  await saveDoc(conn,'counselorDirectory',oldId,{...oldDirectory.data,active:false,replacedByCounselorId:targetId,replacedAt:now,updatedAt:now},oldDirectory);
}
