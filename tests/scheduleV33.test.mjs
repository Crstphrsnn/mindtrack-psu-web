import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {manilaDateKey, previousDateKey, nextDateKey, scheduleDayBuckets, isConfirmedScheduleStatus} from '../src/utils/scheduleReminders.mjs';
import {planScheduleReminder} from '../server/scheduleReminderPlan.mjs';
import {createTomorrowReminders} from '../server/scheduleReminderWorker.mjs';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const today='2026-11-26';
const row=(id,date,status='Rescheduled')=>({id,date,status,time:'10:00',assignedCounselorId:'c1',ownerName:'PRIVATE'});
const example={collection:'consultations',id:'a',record:row('a','2026-11-27'),counselorId:'c1',today};
test('Nov 23 cannot appear as active on Nov 26; today and upcoming do not overlap',()=>{
 const past=row('old','2026-11-23'), current=row('now',today), next=row('next','2026-11-27'), later=row('later','2026-11-28');
 const list=[past,current,next,later,row('invalid','2026-02-30'),{date:today}];
 const b=scheduleDayBuckets(list,today);
 assert.deepEqual(b.today,[current]); assert.deepEqual(b.upcoming,[next,later]); assert.deepEqual(b.active,[current,next,later]); assert.deepEqual(b.tomorrow,[next]); assert.deepEqual(b.overdue,[past]);
 assert.equal(list[0].status,'Rescheduled'); assert.equal(list.length,6);
});
test('Philippine date rolls over at local midnight, including year/leap-day boundaries',()=>{
 assert.equal(manilaDateKey(new Date('2026-11-25T15:59:59Z')),'2026-11-25');
 assert.equal(manilaDateKey(new Date('2026-11-25T16:00:00Z')),today);
 assert.equal(previousDateKey('2027-01-01'),'2026-12-31'); assert.equal(nextDateKey('2028-02-28'),'2028-02-29');
});
test('UI and worker agree on scheduled statuses, not pending, terminated or referral',()=>{
 for(const status of ['Scheduled for counseling','Schedule for counseling','Rescheduled','Follow-up Counseling',' Rescheduled ']) {
  assert.equal(isConfirmedScheduleStatus(status),true); assert.ok(planScheduleReminder({...example,record:{...example.record,status}}));
 }
 for(const status of ['Pending approval','For review','Terminated','Concluded','For referral','Canceled','Follow up Counseling is recommended']) {
  assert.equal(isConfirmedScheduleStatus(status),false); assert.equal(planScheduleReminder({...example,record:{...example.record,status}}),null);
 }
});
test('day-before notice uses original dedup key, next-day notice is separate and private',()=>{
 const reminder=planScheduleReminder(example);
 assert.equal(reminder.notificationId,'schedule-reminder-'+createHash('sha256').update(JSON.stringify(['consultations','a','c1','2026-11-27','10:00',0])).digest('hex'));
 assert.match(reminder.data.message,/2026-11-27/);
 const overdue=planScheduleReminder({...example,today:'2026-11-28',kind:'overdue'});
 assert.notEqual(overdue.notificationId,reminder.notificationId);
 assert.equal(overdue.data.notificationType,'schedule_overdue'); assert.equal(overdue.data.appointmentDate,'2026-11-27');
 assert.ok(!JSON.stringify([reminder,overdue]).includes('PRIVATE'));
 assert.equal(planScheduleReminder({...example,today:'2026-11-29',kind:'overdue'}).notificationId,overdue.notificationId);
 assert.equal(planScheduleReminder({...example,today:'2026-12-05',kind:'overdue'}),null);
 assert.equal(planScheduleReminder({...example,kind:'overdue'}),null);
 assert.equal(planScheduleReminder({...example,record:{...example.record,time:''}}),null);
});
function mockDatabase() {
 const data=new Map(), notices=new Map();
 const set=(collection,id,record)=>data.set(`${collection}/${id}`,{data:record});
 const accounts=new Set(['c1','c2']);
 const conn={execute:async(sql,[id])=>{assert.match(sql,/role='counselor'.*approval_status='Approved'.*disabled=0.*email_verified_at IS NOT NULL/);return [[...(accounts.has(id)?[{id}]:[])]];}};
 const db={pool:{execute:async(sql,dates)=>{assert.match(sql,/BETWEEN \? AND \?/);return [[...data].filter(([key,value])=>['consultations','individualInventory'].includes(key.split('/')[0])&&value.data.date >= dates[0] && value.data.date <= dates[1]).map(([key])=>{const [collection,id]=key.split('/');return {collection,id};})];}},transaction:async fn=>fn(conn),row:async(_conn,collection,id)=>collection==='notifications'?notices.get(id):data.get(`${collection}/${id}`),saveDoc:async(_conn,collection,id,doc)=>{assert.equal(collection,'notifications');assert.ok(!notices.has(id));notices.set(id,{data:doc});}};
 return {db,set,accounts,notices};
}
test('real worker logic: tomorrow and yesterday notify active assigned counselor once across repeated scans',async()=>{
 const {db,set,notices}=mockDatabase();
 set('consultations','a',row('a','2026-11-27'));set('consultations','b',row('b','2026-11-25'));
 set('consultations','old',row('old','2026-11-23'));set('consultations','done',row('done','2026-11-25','Terminated'));
 set('consultations','pending',row('pending','2026-11-27','Pending approval'));
 const now=new Date('2026-11-25T16:01:00Z'); await createTomorrowReminders(now,db); await createTomorrowReminders(now,db);
 assert.equal(notices.size,3); assert.deepEqual([...notices.values()].map(x=>x.data.notificationType).sort(),['schedule_overdue','schedule_overdue','schedule_reminder']);
 assert.ok([...notices.values()].every(x=>x.data.ownerId==='c1'));
});
test('worker uses current assignment for linked walk-ins, owner for manual walk-ins, skips invalid account',async()=>{
 const {db,set,notices}=mockDatabase();
 set('profiles','s1',{assignedCounselorId:'c2'});
 set('individualInventory','linked',{...row('linked','2026-11-27'),studentId:'s1',createdById:'c1'});
 set('individualInventory','manual',{...row('manual','2026-11-27'),createdById:'c1'});
 set('individualInventory','noassignment',{...row('noassignment','2026-11-27'),studentId:'unknown',createdById:'c1'});
 set('consultations','disabled',{...row('disabled','2026-11-27'),assignedCounselorId:'disabled'});
 await createTomorrowReminders(new Date('2026-11-25T16:00:00Z'),db);
 assert.deepEqual([...notices.values()].map(x=>[x.data.sourceId,x.data.ownerId]).sort(),[['linked','c2'],['manual','c1']]);
});
test('worker rechecks records and date inside transaction after reschedule or termination',async()=>{
 const {db,set,notices}=mockDatabase(); set('consultations','a',row('a','2026-11-27'));set('consultations','b',row('b','2026-11-25'));
 const execute=db.pool.execute;db.pool.execute=async(...args)=>{const result=await execute(...args);set('consultations','a',row('a','2026-11-28'));set('consultations','b',row('b','2026-11-25','Terminated'));return result;};
 await createTomorrowReminders(new Date('2026-11-25T16:00:00Z'),db);assert.equal(notices.size,0);
});
test('schedule view keeps history and review separate; old notification routes to review and opens existing appointment',()=>{
 const app=read('src/App.jsx');const schedule=app.slice(app.indexOf('function Schedule()'),app.indexOf('function Accounts()'));
 assert.match(schedule,/scheduleView === "overdue"\s*\? overdueAppointments/);
 assert.match(schedule,/activeAppointments\)\.filter\(row => row.date === activeDate\)/);
 assert.match(schedule,/activeAppointments\.forEach\(row => calendarCounts/);
 assert.match(schedule,/date < today \? "overdue" : "schedule"/);
 assert.match(schedule,/openAppointment\(\s*row\s*\)/);
 assert.match(read('server/start.js'),/startScheduleReminderWorker\(\)/);
 assert.match(read('server/scheduleReminderWorker.mjs'),/5\*60\*1000/);
});
test('worker recovers after an outage without repeating yesterday notice or warning after start time',async()=>{
 const {db,set,notices}=mockDatabase();
 set('consultations','already',row('already','2026-11-26'));
 await createTomorrowReminders(new Date('2026-11-25T01:00:00Z'),db);
 set('consultations','missed',row('missed','2026-11-26'));
 set('consultations','started',{...row('started','2026-11-26'),time:'08:00'});
 await createTomorrowReminders(new Date('2026-11-26T01:00:00Z'),db);
 await createTomorrowReminders(new Date('2026-11-26T01:05:00Z'),db);
 assert.equal(notices.size,2);
 assert.deepEqual([...notices.values()].map(x=>x.data.sourceId).sort(),['already','missed']);
 assert.match([...notices.values()].find(x=>x.data.sourceId==='missed').data.title,/today/);
});
