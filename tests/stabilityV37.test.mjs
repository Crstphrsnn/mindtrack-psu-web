import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { referralSlipForDisplay } from '../src/utils/referralFields.mjs';
import { planScheduleReminder, appointmentMinutes, recoveryStart } from '../server/scheduleReminderPlan.mjs';
import { inspectSystemHealth } from '../server/systemHealthV37.mjs';
import { ACTIVE_ACCOUNT_ROWS_SQL, ORPHAN_PROFILE_COUNT_SQL } from '../server/accountApprovalV24.mjs';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('legacy slip displays recorded reason only and does not fabricate missing information',()=>{
  assert.deepEqual(referralSlipForDisplay({reason:'Historical reason', counselorRemarks:'Remarks', privateNotes:'PRIVATE'}),{reasonForReferral:'Historical reason',legacySlip:true});
  assert.deepEqual(referralSlipForDisplay({}),{reasonForReferral:'',legacySlip:true});
  assert.equal(referralSlipForDisplay(null),null);
});
test('modern referral slip wins over legacy reason; partial slip uses existing root reason',()=>{
  const full={reason:'Old root reason',slip:{reasonForReferral:'Slip reason',yearLevel:'4'}};
  assert.deepEqual(referralSlipForDisplay(full),{reasonForReferral:'Slip reason',yearLevel:'4',legacySlip:false});
  assert.deepEqual(referralSlipForDisplay({reason:'Old root reason',slip:{reasonForReferral:' ',yearLevel:'4'}}),{reasonForReferral:'Old root reason',yearLevel:'4',legacySlip:false});
  assert.equal(full.slip.reasonForReferral,'Slip reason');
});
test('referral fallback uses authorized fresh read and preserves staff read-only update',()=>{
  const app=read('src/App.jsx'), service=read('src/services/referralService.js');
  assert.match(service,/await getDoc\(doc\(db, "referrals", referralId\)\)/);
  assert.match(service,/if \(!snap.exists\(\)\) return null;/);
  assert.match(service,/referralSlipForDisplay\(normalizeFirestoreData\(snap.data\(\)\)\)/);
  assert.match(app,/slip.legacySlip \? \[\["Reason for Referral", slip.reasonForReferral\]\]/);
  assert.match(app,/key=\{selectedSuperAdminReferral.id\} referralId=\{selectedSuperAdminReferral.id\}/);
  assert.match(app,/key=\{selectedCounselorReferral.id\} referralId=\{selectedCounselorReferral.id\}/);
  assert.match(app,/key=\{row.id\}\s+referralId=\{row.id\}\s+referralStatus=/);
  assert.match(app,/referralStatus !== undefined &&/);
});
test('all three transfer submission paths share one dismissible success dialog, only after await',()=>{
  const app=read('src/App.jsx'), page=read('src/pages/counselor/CounselorTransfers.jsx'), dialog=read('src/components/TransferSuccessDialog.jsx');
  for (const [start,end] of [['async function openProfileTransfer','return ('],['async function requestCounselorTransfer(row)','async function saveRequestUpdate']]) {
    const block=app.slice(app.indexOf(start),app.indexOf(end,app.indexOf(start)+start.length));
    assert.match(block,/await submitOneTimeCounselorTransfer[\s\S]*setTransferSuccessV37\(true\);[\s\S]*catch/);
    assert.match(block,/transferInFlightV37.current = true/);
    assert.match(block,/finally \{ transferInFlightV37.current = false; \}/);
    assert.doesNotMatch(block,/alert\("Transfer request sent/);
  }
  assert.equal((app.match(/transferSuccessV37 && <TransferSuccessDialog/g)||[]).length,2);
  assert.match(page,/transferConfirmation && <TransferSuccessDialog/);
  assert.match(page,/if \(transferSubmitLock.current \|\| !isCounselor\) return/);
  assert.match(dialog,/role="dialog" aria-modal="true"/);
  assert.match(dialog,/onClick=\{onDismiss\}>OK/);
});
const appointment={collection:'consultations',id:'appointment',counselorId:'c1',record:{date:'2026-11-27',time:'10:00 AM',status:'Scheduled for counseling'}};
test('same-day recovery before appointment shares original advance notification identity',()=>{
  const advance=planScheduleReminder({...appointment,today:'2026-11-26'});
  const recovery=planScheduleReminder({...appointment,today:'2026-11-27',kind:'today',now:new Date('2026-11-27T01:59:00Z')});
  assert.equal(recovery.notificationId,advance.notificationId);
  assert.match(recovery.data.message,/today \(2026-11-27\)/);
  assert.equal(planScheduleReminder({...appointment,today:'2026-11-27',kind:'today',now:new Date('2026-11-27T02:00:00Z')}),null);
  assert.equal(planScheduleReminder({...appointment,today:'2026-11-27',kind:'today',now:new Date('2026-11-26T15:00:00Z')}),null);
  assert.equal(planScheduleReminder({...appointment,today:'2026-11-27',kind:'today',now:new Date('2026-11-27T01:00:00Z'),record:{...appointment.record,time:'invalid'}}),null);
});
test('overdue recovery deduplicates across seven-day window; malformed and resolved appointments excluded',()=>{
  assert.equal(recoveryStart('2027-01-03'),'2026-12-27');
  const first=planScheduleReminder({...appointment,today:'2026-11-28',kind:'overdue'});
  assert.equal(planScheduleReminder({...appointment,today:'2026-12-04',kind:'overdue'}).notificationId,first.notificationId);
  assert.equal(planScheduleReminder({...appointment,today:'2026-12-05',kind:'overdue'}),null);
  assert.equal(planScheduleReminder({...appointment,today:'2026-11-28',kind:'overdue',record:{...appointment.record,status:'Terminated'}}),null);
  assert.equal(planScheduleReminder({...appointment,today:'2026-03-01',kind:'overdue',record:{...appointment.record,date:'2026-02-30'}}),null);
  assert.equal(appointmentMinutes('12:00 AM'),0); assert.equal(appointmentMinutes('12:00 PM'),720); assert.equal(appointmentMinutes('13:30'),810); assert.equal(appointmentMinutes('00:00 PM'),null);
});
function fakeHealthDb() {
  const queries=[];
  const db={execute:async(sql,args)=>{
    queries.push(sql);
    assert.match(sql,/^(SELECT|SHOW)/);
    if(sql===ACTIVE_ACCOUNT_ROWS_SQL) return [[
      {account_id:'id-good',profile_id:'id-good',email:'person@example.test',role:'student',approval_status:'Approved',disabled:0,email_verified_at:'yes',profile_data:{name:'PRIVATE NAME',email:'person@example.test',role:'student'}},
      {account_id:'id-bad',profile_id:'id-bad',email:'person2@example.test',role:'student',approval_status:'Pending approval',disabled:0,profile_data:{email:'other@example.test',role:'student'}},
      {account_id:'id-missing',profile_id:null,email:'person3@example.test',role:'student',approval_status:'Pending approval',disabled:0}
    ]];
    if(sql===ORPHAN_PROFILE_COUNT_SQL) return [[{count:'1'}]];
    if(sql.startsWith('SHOW')) return [[{Type:"enum('Pending approval','Approved','Rejected')"}]];
    if(sql.startsWith('SELECT COUNT(*)')) return [[{count:2}]];
    if(sql.startsWith('SELECT collection')) {assert.deepEqual(args,['accountRejectionEmailOutbox','notificationEmailOutbox','accountApprovalEmailOutbox']);return [[{collection:'accountRejectionEmailOutbox',state:'pending',count:3},{collection:'notificationEmailOutbox',state:'sent',count:2},{collection:'accountRejectionEmailOutbox',state:'arbitrary private value',count:1}]];}
    if(sql.startsWith('SELECT d.id')) return [[{id:'id-orphan'}]];
    throw new Error('Unexpected query');
  }};
  return {db,queries};
}
test('health diagnostic only reads and emits aggregate counts without secrets or identities by default',async()=>{
  const {db,queries}=fakeHealthDb();
  const report=await inspectSystemHealth(db,{env:{EMAIL_PROVIDER:'gmail',NODE_ENV:'production',GMAIL_CLIENT_SECRET:'SECRET'}});
  assert.equal(report.accounts.approved,1); assert.equal(report.accounts.identityMismatch,1); assert.equal(report.accounts.missingProfile,1); assert.equal(report.accounts.orphanProfiles,1);
  assert.equal(report.accounts.embeddedProfileIdMismatch,2); assert.equal(report.email.configured,false); assert.equal(report.email.publicUrlValid,false);
  assert.equal(report.email.outboxes.accountRejectionEmailOutbox.pending,3); assert.equal(report.email.outboxes.accountRejectionEmailOutbox.unknown,1);
  assert.doesNotMatch(JSON.stringify(report),/SECRET|PRIVATE NAME|example\.test|id-bad|id-orphan|arbitrary private value/);
  assert.equal(queries.length,5); assert.equal(report.readOnly,true);
});
test('opt-in local diagnostic identifies exact records without merging or exposing their contents',async()=>{
  const {db}=fakeHealthDb(); const report=await inspectSystemHealth(db,{env:{},details:true});
  assert.deepEqual(report.operatorOnly.orphanProfileIds,['id-orphan']);
  assert.deepEqual(report.operatorOnly.accountIssues,[{id:'id-bad',issue:'identityMismatch'},{id:'id-missing',issue:'missingProfile'}]);
  assert.doesNotMatch(JSON.stringify(report),/example\.test|PRIVATE NAME/);
});
