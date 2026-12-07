import { createHash } from 'node:crypto';
import { nextDateKey, previousDateKey, isConfirmedScheduleStatus, scheduleDateFromSearch, manilaDateKey } from '../src/utils/scheduleReminders.mjs';
// Bound missed-overdue delivery to seven calendar days to avoid flooding on upgrade.
// Older unresolved appointments remain available in the existing Needs review screen.
export const RECOVERY_DAYS = 7;
export function recoveryStart(today) {
  let day = today;
  for (let i=0; i<RECOVERY_DAYS; i++) day = previousDateKey(day);
  return day;
}
export function appointmentMinutes(time) {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(String(time || '').trim());
  if (!m) return null;
  let hour = Number(m[1]); const minute = Number(m[2]);
  if (minute > 59 || (m[3] ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (m[3]) hour = hour % 12 + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return hour*60+minute;
}
function isBeforeTodayAppointment(time, today, now) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()) || manilaDateKey(now) !== today) return false;
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const get = type => Number(parts.find(p=>p.type===type)?.value);
  const minutes = appointmentMinutes(time);
  return minutes !== null && minutes > get('hour')*60+get('minute');
}
export function planScheduleReminder({collection,id,record,counselorId,today,kind='tomorrow',now}) {
  if (!['tomorrow','today','overdue'].includes(kind)) return null;
  const overdue = kind === 'overdue';
  if (!['consultations','individualInventory'].includes(collection) || !id || !record || !counselorId || !isConfirmedScheduleStatus(record.status) || !record.time) return null;
  if (!scheduleDateFromSearch(new URLSearchParams({date:record.date}).toString()) || !scheduleDateFromSearch(new URLSearchParams({date:today}).toString())) return null;
  if (overdue ? (record.date < recoveryStart(today) || record.date >= today) : kind === 'today' ? (record.date !== today || !isBeforeTodayAppointment(record.time,today,now)) : record.date !== nextDateKey(today)) return null;
  // Keep the original reminder identity for existing notifications. A separate key
  // permits exactly one review notice; same-day recovery shares the advance reminder key.
  const identity = [collection,id,counselorId,record.date,record.time,record.sessionNumber || 0];
  if (overdue) identity.push('overdue');
  const notificationId = 'schedule-reminder-' + createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  return {notificationId, data:{ownerId:counselorId,
    title:overdue ? 'Past counseling appointment — review needed' : kind === 'today' ? 'Counseling appointment today' : 'Counseling schedule reminder',
    message:overdue ? `A counseling appointment dated ${record.date} still needs an outcome review. Open Schedule to review its current status. No outcome was assigned automatically.` : kind === 'today' ? `Reminder: a counseling appointment is scheduled for today (${record.date}). Open Schedule to confirm the latest appointment details.` : `Reminder: a counseling appointment is scheduled for ${record.date}. Open Schedule to confirm the latest appointment details.`,
    notificationType:overdue ? 'schedule_overdue' : 'schedule_reminder',sourceType:'schedule',sourceId:id,targetPath:'/schedule',appointmentDate:record.date,senderRole:'system',senderId:'system',senderName:'MindTrack',read:false,cleared:false}};
}
