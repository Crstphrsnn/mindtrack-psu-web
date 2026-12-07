import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {permitted} from '../server/security.js';
import {manilaDateKey,nextDateKey,partitionScheduleReminders} from '../src/utils/scheduleReminders.mjs';
import {planScheduleReminder} from '../server/scheduleReminderPlan.mjs';
const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
const student={id:'s1',role:'student',approval_status:'Approved',email_verified_at:'verified',disabled:0};
const draft={ownerId:'s1',draft:{}};
const canDelete=(user,id,before=draft)=>permitted({user,collection:'assessmentProgress',id,action:'delete',before,after:null,lookup:async()=>null});
test('student may delete own assessment draft but never another user draft',async()=>{
 assert.equal(await canDelete(student,'s1'),true);
 assert.equal(await canDelete(student,'s1',null),true);
 assert.equal(await canDelete(student,'s2'),false);
 assert.equal(await canDelete(student,'s1',{ownerId:'s2'}),false);
 assert.equal(await canDelete({...student,role:'super_admin'},'s1'),false);
 assert.equal(await canDelete({...student,approval_status:'Pending approval'},'s1'),false);
});
test('notification route matches registered student route; old paths recover',()=>{
 const app=read('src/App.jsx');
 assert.match(app,/path="\/consultations"/);
 assert.match(app,/"\/counseling-requests" : "\/consultations"/);
 assert.match(app,/\["\/counseling", "\/consultations"\]\.includes\(row.targetPath\)/);
 assert.match(app,/requestId: consultationId/);
});
test('referral recommendations follow private summary rather than public remarks',()=>{
 const part=read('src/App.jsx').split('function ReferralPrivateCounselingNotes')[1].split('function ReferralSlipDetails')[0];
 const grid=part.match(/<div className="referral-private-notes-grid">([\s\S]*?)<\/div>/)?.[1];
 assert.ok(grid, 'Private notes must have one shared grid');
 const fields=[...grid.matchAll(/<label>\s*([^<]+?)\s*<textarea rows="4" value=\{notes\.(\w+)\}/g)].map(match=>[match[1].trim(),match[2]]);
 assert.deepEqual(fields,[['Case History','caseHistory'],['Summary of Counseling Session','counselingSessionSummary'],["Counselor's Observation",'counselorObservation'],['Recommendations','recommendations']]);
 assert.doesNotMatch(part,/referral-recommendations-under-remarks/);
 const css=read('src/styles.css');
 assert.match(css,/\.referral-private-notes-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
 assert.match(css,/\.referral-private-notes-grid textarea\s*\{[^}]*min-height:\s*112px/);
 assert.match(part,/saveReferralNotes\(referral.id, notes\)/);
});
test('Manila dates handle midnight and year rollover; overdue is not upcoming',()=>{
 assert.equal(manilaDateKey(new Date('2026-11-26T16:00:00Z')),'2026-11-27');
 assert.equal(nextDateKey('2026-12-31'),'2027-01-01');
 assert.deepEqual(partitionScheduleReminders([{date:'2026-11-23'},{date:'2026-11-27'},{date:'2026-11-28'}],'2026-11-27'),{tomorrow:[{date:'2026-11-28'}],overdue:[{date:'2026-11-23'}]});
});
test('tomorrow reminder is stable, private and only for scheduled appointment',()=>{
 const input={collection:'consultations',id:'c1',counselorId:'counselor1',today:'2026-11-27',record:{date:'2026-11-28',time:'10:00',status:'Scheduled for counseling',ownerName:'SECRET',counselorRemarks:'SECRET'}};
 const result=planScheduleReminder(input);
 assert.equal(result.notificationId,planScheduleReminder(input).notificationId);
 assert.equal(result.data.ownerId,'counselor1');
 assert.equal(result.data.targetPath,'/schedule');
 assert.ok(!JSON.stringify(result).includes('SECRET'));
 assert.notEqual(result.notificationId,planScheduleReminder({...input,record:{...input.record,time:'11:00'}}).notificationId);
 assert.equal(planScheduleReminder({...input,record:{...input.record,status:'Terminated'}}),null);
 assert.equal(planScheduleReminder({...input,record:{...input.record,date:'2026-11-23'}}),null);
});
test('automatic linking excludes rejected and disabled duplicate accounts but not valid competing identities',()=>{
 assert.match(read('server/app.js'),/a\.approval_status <> 'Rejected' AND a\.disabled=0/);
});
test('transfer confirmation uses a dialog and is only set after request success',()=>{
 const source=read('src/pages/counselor/CounselorTransfers.jsx');
 assert.match(source,/await submitOneTimeCounselorTransfer[\s\S]*?setTransferConfirmation\(true\)/);
 assert.match(source,/transferConfirmation && <TransferSuccessDialog/);
 assert.match(read('src/components/TransferSuccessDialog.jsx'),/role="dialog" aria-modal="true"/);
});
