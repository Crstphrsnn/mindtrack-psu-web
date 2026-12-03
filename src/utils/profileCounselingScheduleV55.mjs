import { walkInSessionLabel } from './walkInSessionsV57.mjs';
import { isConfirmedScheduleStatus } from './scheduleReminders.mjs';
const requested = new Set(['Pending approval','For review','Approved']);
const sessionScheduled = new Set(['Scheduled','Rescheduled','Follow-up Counseling','Scheduled for counseling','Schedule for counseling']);
const number = row => Number(row?.sessionNumber || 0);
// One current appointment per online case. Never show old reschedule events as new bookings.
export function profileCounselingSchedule(consultations=[], sessions=[], walkIns=[], ownerId) {
  const result=[];
  const latestByCase=new Map();
  for (const session of sessions) {
    if (!session.consultationId || (session.ownerId && session.ownerId!==ownerId)) continue;
    const old=latestByCase.get(session.consultationId);
    if (!old || number(session)>number(old)) latestByCase.set(session.consultationId,session);
  }
  for (const row of consultations) {
    if (row.ownerId!==ownerId || (!isConfirmedScheduleStatus(row.status) && !requested.has(row.status))) continue;
    const latest=latestByCase.get(row.id);
    const useSession=latest && number(latest)>=Number(row.lastSessionNumber || row.sessionNumber || 1) && sessionScheduled.has(latest.status) && (latest.date || latest.scheduledDate) && (latest.time || latest.scheduledTime);
    const date=useSession ? (latest.date || latest.scheduledDate) : row.date;
    const time=useSession ? (latest.time || latest.scheduledTime) : row.time;
    if (!date) continue;
    result.push({id:`online-${row.id}`,category:row.category || 'Online counseling request',mode:row.mode,date,time,
      status:useSession && number(latest)>1 ? (latest.status==='Rescheduled' ? 'Rescheduled' : 'Follow-up Counseling') : row.status,
      sessionNumber:useSession ? number(latest) : Number(row.lastSessionNumber || row.sessionNumber || 0),source:'Online request'});
  }
  for (const row of walkIns) {
    if (row.studentId!==ownerId || !isConfirmedScheduleStatus(row.status) || !row.date || !row.time) continue;
    result.push({id:`walkin-${row.id}`,category:'Walk-in counseling',date:row.date,time:row.time,status:row.status,sessionNumber:number(row),sessionLabel:row.sessionLabel||walkInSessionLabel(number(row)),source:'Walk-in counseling'});
  }
  return result.sort((a,b)=>String(a.date).localeCompare(String(b.date)) || String(a.time||'').localeCompare(String(b.time||'')) || a.id.localeCompare(b.id));
}
