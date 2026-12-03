// Philippine calendar days, independent of the browser's timezone.
export function manilaDateKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get = type => parts.find(part => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function shiftDateKey(day, days) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}
export const nextDateKey = day => shiftDateKey(day, 1);
export const previousDateKey = day => shiftDateKey(day, -1);

// Same confirmed statuses in the worker and the calendar, including legacy aliases.
const scheduledStatuses = new Set(['Scheduled for counseling','Schedule for counseling','Rescheduled','Follow-up Counseling']);
export function isConfirmedScheduleStatus(status) {
  return scheduledStatuses.has(String(status || '').trim());
}

// Pass only confirmed appointments. Past dates remain available for review, never upcoming.
export function scheduleDayBuckets(rows, today) {
  const valid = rows.filter(row => row.date && scheduleDateFromSearch(new URLSearchParams({date:row.date}).toString()) && row.time);
  const {tomorrow, overdue} = partitionScheduleReminders(valid, today);
  return {today:valid.filter(row => row.date === today), upcoming:valid.filter(row => row.date > today), active:valid.filter(row => row.date >= today), tomorrow, overdue};
}
export function partitionScheduleReminders(scheduledRows, today) {
  const tomorrow = nextDateKey(today);
  return {tomorrow: scheduledRows.filter(row => row.date === tomorrow), overdue: scheduledRows.filter(row => row.date && row.date < today)};
}

// Validate notification dates before putting them into a route or calendar state.
export function scheduleDateFromSearch(search) {
  const date = new URLSearchParams(search).get('date') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === date ? date : '';
}
