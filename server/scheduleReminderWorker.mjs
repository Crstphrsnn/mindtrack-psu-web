import { manilaDateKey, nextDateKey } from '../src/utils/scheduleReminders.mjs';
import { planScheduleReminder, recoveryStart } from './scheduleReminderPlan.mjs';
// Durable in-app notifications, never clinical details or email. Stable IDs prevent duplicates.
export async function createTomorrowReminders(now = new Date(), dependencies = null) {
  const { pool, row, saveDoc, transaction } = dependencies || await import("./db.js");
  const today = manilaDateKey(now), tomorrow = nextDateKey(today), earliest = recoveryStart(today);
  const [candidates] = await pool.execute("SELECT collection,id FROM documents WHERE collection IN ('consultations','individualInventory') AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.date')) BETWEEN ? AND ?",[earliest,tomorrow]);
  for (const candidate of candidates) {
    try {
      await transaction(async conn => {
        const found = await row(conn,candidate.collection,candidate.id,true);
        const data = found?.data;
        if (!data) return;
        let counselorId = data.assignedCounselorId;
        if (candidate.collection === 'individualInventory') {
          counselorId = data.studentId ? (await row(conn,'profiles',data.studentId,true))?.data?.assignedCounselorId : (data.assignedCounselorId || data.createdById);
        }
        if (!counselorId) return;
        const [[account] = []] = await conn.execute("SELECT id FROM accounts WHERE id=? AND role='counselor' AND approval_status='Approved' AND disabled=0 AND email_verified_at IS NOT NULL",[counselorId]);
        if (!account) return;
        const kind = data.date < today ? "overdue" : data.date === today ? "today" : "tomorrow";
        const planned = planScheduleReminder({collection:candidate.collection,id:candidate.id,record:data,counselorId,today,kind,now});
        if (!planned || await row(conn,'notifications',planned.notificationId,true)) return;
        await saveDoc(conn,'notifications',planned.notificationId,{...planned.data,createdAt:now.toISOString()},null);
      });
    } catch (error) {
      if (!['ER_DUP_ENTRY','ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error.code)) console.error('Schedule reminder record failed:',error.code || 'worker/error');
      // Concurrent worker or update; the next interval reconciles safely.
    }
  }
}
export function startScheduleReminderWorker() {
  let running=false;
  const run=async()=>{if(running)return;running=true;try{await createTomorrowReminders();}catch(error){console.error('Schedule reminder worker failed:',error.code || 'worker/error');}finally{running=false;}};
  void run();
  const timer=setInterval(run,5*60*1000);
  timer.unref();
  return ()=>clearInterval(timer);
}
