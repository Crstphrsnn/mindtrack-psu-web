/** Shared pure validation for the Individual Inventory appointment workflow. */
export const INVENTORY_STATUSES = Object.freeze([
  'Pending approval', 'Scheduled for counseling', 'Rescheduled',
  'Follow-up Counseling', 'For referral', 'Terminated'
]);
export const APPOINTMENT_STATUSES = Object.freeze([
  'Scheduled for counseling', 'Rescheduled', 'Follow-up Counseling'
]);
export const validDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v||'')) &&
  !Number.isNaN(new Date(`${v}T12:00:00`).getTime()) && new Date(`${v}T12:00:00`).toISOString().slice(0,10) === v;
export const validTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v||''));
const fail = message => { throw new Error(message); };
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const text = value => String(value||'').trim();
export function inventoryTransition(previous, input, at = new Date().toISOString()) {
  const status = text(input.status || previous?.status || 'Pending approval');
  if (!INVENTORY_STATUSES.includes(status)) fail('Invalid Individual Inventory status.');
  if (!previous && status==='Follow-up Counseling') fail('Schedule the first counseling session before a follow-up.');
  const oldHistory = Array.isArray(previous?.sessionHistory) ? previous.sessionHistory : [];
  const priorStatus = previous?.status || 'Pending approval';
  const date = text(input.date), time = text(input.time);
  const changed = !previous || status!==priorStatus || date!==text(previous.date) || time!==text(previous.time);
  const appointment = APPOINTMENT_STATUSES.includes(status);
  if (appointment && (!validDate(date) || !validTime(time))) fail('Select a valid appointment date and time.');
  // A follow-up is a new session even if date/time happen to be unchanged.
  if (changed && appointment && `${date}T${time}` < at.slice(0,16)) fail('Select a future appointment date and time.');
  const sessionNumber = Number(previous?.sessionNumber||0) || 0;
  const nextNumber = status==='Follow-up Counseling' && changed ? Math.max(1,sessionNumber)+1
    : appointment ? Math.max(1,sessionNumber) : sessionNumber;
  const history = changed ? [...oldHistory, {status,date:appointment?date:'',time:appointment?time:'',sessionNumber:nextNumber,createdAt:at}] : oldHistory;
  if (history.length>120) fail('Maximum session history reached.');
  return { status,date:appointment?date:'',time:appointment?time:'',sessionNumber:nextNumber,sessionHistory:history };
}
export function validateInventoryTransition(previous, after) {
  if (!after || !INVENTORY_STATUSES.includes(after.status)) return false;
  const oldHistory=Array.isArray(previous?.sessionHistory)?previous.sessionHistory:[];
  const nextHistory=after.sessionHistory;
  if (!Array.isArray(nextHistory) || nextHistory.length>120 || nextHistory.length<oldHistory.length) return false;
  if (!same(nextHistory.slice(0,oldHistory.length),oldHistory)) return false;
  const changes = !previous || after.status !== (previous.status||'Pending approval') ||
    text(after.date)!==text(previous.date) || text(after.time)!==text(previous.time);
  if (nextHistory.length!==oldHistory.length+(changes?1:0)) return false;
  if (APPOINTMENT_STATUSES.includes(after.status) && (!validDate(after.date)||!validTime(after.time))) return false;
  if (!APPOINTMENT_STATUSES.includes(after.status) && (after.date||after.time)) return false;
  if (!changes) return Number(after.sessionNumber||0)===Number(previous?.sessionNumber||0);
  const added=nextHistory[nextHistory.length-1];
  const expectedNumber=after.status==='Follow-up Counseling' ? Math.max(1, Number(previous?.sessionNumber||0))+1 :
    APPOINTMENT_STATUSES.includes(after.status) ? Math.max(1,Number(previous?.sessionNumber||0)) : Number(previous?.sessionNumber||0);
  if (!added || added.status!==after.status || added.date!== (after.date||'') || added.time!==(after.time||'') ||
      added.sessionNumber!==expectedNumber || Number(after.sessionNumber)!==expectedNumber ||
      !Number.isFinite(Date.parse(added.createdAt)) || Date.parse(added.createdAt)>Date.now()+60_000) return false;
  return true;
}
