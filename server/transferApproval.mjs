// Server-owned transfer application: all linked records and active bookings change
// in one MySQL transaction. No browser-supplied counselor/owner IDs are trusted.
export function transferError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
const iso = () => new Date().toISOString();
const recordsForOwner = async (conn, collection, ownerId) => {
  const [found] = await conn.execute(
    `SELECT id,data,version FROM documents WHERE collection=? AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.ownerId'))=? FOR UPDATE`,
    [collection, ownerId]
  );
  return found.map(r => ({ id:r.id, data:parse(r.data), version:Number(r.version) }));
};
const history = (existing, oldId) => [...new Set([...(Array.isArray(existing) ? existing : []), oldId].filter(Boolean))];
const terminal = status => ['terminated','concluded','cancelled','canceled','completed'].includes(String(status || '').toLowerCase());

export async function applyCounselorTransfer(conn, { transferId, actor, row, saveDoc }) {
  if (!/^[A-Za-z0-9_:-]{1,128}$/.test(String(transferId || '')))
    throw transferError(400,'transfer/invalid-id','Invalid transfer request.');
  if (!actor || actor.role !== 'counselor' || actor.disabled || actor.approval_status !== 'Approved' || !actor.email_verified_at)
    throw transferError(403,'permission-denied','Only an approved receiving counselor can apply transfers.');
  const transfer = await row(conn,'transferRequests',transferId,true);
  if (!transfer) throw transferError(404,'transfer/not-found','Transfer request not found.');
  const t = transfer.data;
  if (t.targetCounselorId !== actor.id)
    throw transferError(403,'permission-denied','Only the receiving counselor can apply this transfer.');
  if (!['Pending approval','Approved'].includes(t.status))
    throw transferError(409,'transfer/not-active','Only pending or approved transfers can be applied.');
  const ownerId = String(t.ownerId || '');
  const oldId = String(t.requestedById || '');
  const targetId = String(t.targetCounselorId || '');
  if (!ownerId || !oldId || oldId === targetId)
    throw transferError(409,'transfer/invalid-record','Transfer record is incomplete.');
  const student = await row(conn,'profiles',ownerId,true);
  if (!student || student.data.role !== 'student' || student.data.disabled)
    throw transferError(409,'transfer/student-unavailable','The student profile is unavailable.');
  if (t.status === 'Pending approval' && student.data.assignedCounselorId !== oldId)
    throw transferError(409,'transfer/stale-assignment','The student is no longer assigned to the requesting counselor.');
  if (t.status === 'Approved' && (student.data.assignedCounselorId !== targetId || student.data.lastTransferRequestId !== transferId))
    throw transferError(409,'transfer/unsafe-reconciliation','Existing approval no longer matches the current student assignment.');
  if (t.transferAppliedAt && t.status === 'Approved')
    return {ok:true, transferId, ownerId, alreadyApplied:true,
      counts:{assessments:0,consultations:0,sessions:0,bookings:0}};
  const directory = await row(conn,'counselorDirectory',targetId,true);
  if (!directory || directory.data.active !== true)
    throw transferError(409,'transfer/counselor-inactive','Receiving counselor is not active.');
  const name = String(directory.data.name || t.targetCounselorName || '');
  const department = String(directory.data.department || t.targetDepartment || '');
  const now = iso();
  // Fetch all existing records; no partial case update and no unbounded client batch.
  const assessments = await recordsForOwner(conn,'assessments',ownerId);
  const consultations = await recordsForOwner(conn,'consultations',ownerId);
  const sessions = await recordsForOwner(conn,'counselingSessions',ownerId);
  const slots = await recordsForOwner(conn,'counselingScheduleSlots',ownerId);
  const linkedCaseIds = new Set(consultations.map(c => c.id));
  const counts = { assessments:0, consultations:0, sessions:0, bookings:0 };
  const permittedSource = record => !record.assignedCounselorId || record.assignedCounselorId === oldId ||
    record.lastTransferRequestId === transferId || (record.assignedCounselorId === targetId && t.status === 'Pending approval');
  for (const assessment of assessments) {
    const r = assessment.data;
    // New cases created after an earlier approval are never retroactively granted to the former counselor.
    if (t.status === 'Approved' && r.assignedCounselorId === targetId && r.lastTransferRequestId !== transferId) continue;
    if (!permittedSource(r)) throw transferError(409,'transfer/record-assignment','Assessment ownership is inconsistent. Contact the administrator.');
    const next = { ...r, assignedCounselorId:targetId, assignedCounselorName:name,
      assignedCounselorDepartment:department, previousCounselorIds:history(r.previousCounselorIds,oldId),
      lastTransferRequestId:transferId, updatedAt:now };
    await saveDoc(conn,'assessments',assessment.id,next,assessment); counts.assessments++;
  }
  for (const item of consultations) {
    const r = item.data;
    if (t.status === 'Approved' && r.assignedCounselorId === targetId && r.lastTransferRequestId !== transferId) continue;
    if (!permittedSource(r)) throw transferError(409,'transfer/record-assignment','Counseling case ownership is inconsistent. Contact the administrator.');
    const next = { ...r, assignedCounselorId:targetId, assignedCounselorName:name,
      assignedCounselorDepartment:department, previousCounselorIds:history(r.previousCounselorIds,oldId),
      transferStatus:'Approved', lastTransferRequestId:transferId, updatedAt:now };
    await saveDoc(conn,'consultations',item.id,next,item); counts.consultations++;
  }
  // Upcoming session ownership follows the new counselor. Preserve completed
  // sessions as historical entries with their real original counselor.
  const today = now.slice(0,10);
  for (const session of sessions) {
    const r = session.data;
    if (!linkedCaseIds.has(r.consultationId) || r.counselorId !== oldId || !r.date || r.date < today || terminal(r.status)) continue;
    await saveDoc(conn,'counselingSessions',session.id,{...r,counselorId:targetId,counselorName:name,updatedAt:now},session);
    counts.sessions++;
  }
  for (const slot of slots) {
    const r = slot.data;
    if (r.counselorId !== oldId || !linkedCaseIds.has(r.consultationId)) continue;
    // Slot IDs are counselorId__date__time; preserve date/time suffix exactly.
    const oldPrefix = `${oldId}__`;
    if (!slot.id.startsWith(oldPrefix))
      throw transferError(409,'transfer/slot-format','A schedule booking has an unexpected ID.');
    const newId = `${targetId}__${slot.id.slice(oldPrefix.length)}`;
    if (newId.length > 128) throw transferError(409,'transfer/slot-format','New booking ID is too long.');
    const targetSlot = await row(conn,'counselingScheduleSlots',newId,true);
    const activeSlot = ['held','booked'].includes(String(r.state || '').toLowerCase());
    if (activeSlot && targetSlot && ['held','booked'].includes(String(targetSlot.data.state || '').toLowerCase()) &&
        (targetSlot.data.ownerId !== ownerId || targetSlot.data.consultationId !== r.consultationId))
      throw transferError(409,'transfer/schedule-conflict',`Receiving counselor already has a booking on ${r.date || 'the requested date'} at ${r.time || 'that time'}. Reschedule before approving or syncing.`);
    if (activeSlot && (!targetSlot || !['held','booked'].includes(String(targetSlot.data.state || '').toLowerCase()))) {
      await saveDoc(conn,'counselingScheduleSlots',newId,{...r,counselorId:targetId,updatedAt:now},targetSlot);
    }
    await conn.execute('DELETE FROM documents WHERE collection=? AND id=?',['counselingScheduleSlots',slot.id]);
    counts.bookings++;
  }
  await saveDoc(conn,'profiles',ownerId,{...student.data,assignedCounselorId:targetId,
    assignedCounselorName:name,assignedCounselorDepartment:department,
    previousCounselorIds:history(student.data.previousCounselorIds,oldId),transferActive:true,
    lastTransferRequestId:transferId,updatedAt:now},student);
  await saveDoc(conn,'transferRequests',transferId,{...t,status:'Approved',
    approvedById:t.approvedById || actor.id,approvedAt:t.approvedAt || now,
    transferAppliedAt:now,updatedAt:now},transfer);
  return { ok:true, transferId, ownerId, counts };
}
