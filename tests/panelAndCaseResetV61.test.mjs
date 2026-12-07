import test from 'node:test';
import assert from 'node:assert/strict';
import {assertRegistrationEmailAvailable} from '../server/accountRejectionV25.mjs';
import {studentAssessmentView} from '../server/adminAssessmentView.js';
import {emailReminderContent} from '../server/notificationEmailPlan.mjs';
import {planIncomingCounselorNotifications} from '../server/incomingNotificationPlan.js';
import {planCaseReset} from '../scripts/caseResetPlanV61.mjs';
import {permitted} from '../server/security.js';
import {counselingUrgencyForConcern} from '../src/config/counselingUrgency.js';
const approved={id:'student',role:'student',approval_status:'Approved',email_verified_at:'2026-01-01',disabled:0};
test('existing approved and pending emails fail early; rejected disabled exception remains',async()=>{
  const db=a=>({execute:async()=>[[a].filter(Boolean)]});
  for(const account of [approved,{...approved,approval_status:'Pending approval'},{...approved,disabled:1}]) await assert.rejects(assertRegistrationEmailAvailable(db(account),'sample@psu.edu.ph'),{code:'auth/email-already-in-use',status:409});
  await assertRegistrationEmailAvailable(db(null),'sample@psu.edu.ph');
  await assertRegistrationEmailAvailable(db({...approved,approval_status:'Rejected',disabled:1}),'sample@psu.edu.ph');
});
test('new and reassigned preferred counselor receive single urgent server plan',()=>{
  const key='consultations/case';const data={ownerId:'student',assignedCounselorId:'other',urgencyLevel:'Urgent',status:'Pending approval'};
  const run=before=>planIncomingCounselorNotifications(approved,new Map([[key,before]]),new Map([[key,data]]),[key]);
  assert.equal(run(null)[0].assignedCounselorId,'other');assert.equal(run(null)[0].notificationType,'urgent_counseling_request');
  assert.equal(run({data:{...data,assignedCounselorId:'old'}}).length,1);assert.equal(run({data}).length,0);
});
test('urgency validates all added categories and blocks edits to booked case',async()=>{
  const lookup=async(c,id)=>c==='counselorDirectory'?{data:{active:true}}:null;
  for(const category of ['Suicidal thoughts','Bullying','Cyberbullying']) {
    assert.equal(counselingUrgencyForConcern(category),'Urgent');
    const after={ownerId:'student',status:'Pending approval',assignedCounselorId:'other',preferredCounselorId:'other',category,urgencyLevel:'Urgent',urgencyRank:2,roleConflictChecked:false,roleConflictDeclared:false};
    assert.equal(await permitted({user:approved,collection:'consultations',id:'case',action:'create',before:null,after,lookup}),true);
    assert.equal(await permitted({user:approved,collection:'consultations',id:'case',action:'create',before:null,after:{...after,urgencyLevel:'Standard'},lookup}),false);
    assert.equal(await permitted({user:approved,collection:'consultations',id:'case',action:'update',before:{...after,status:'Scheduled for counseling'},after:{...after,status:'Scheduled for counseling',message:'changed'},lookup}),false);
  }
});
test('both staff roles generate urgent referral mail without identity',()=>{
  for(const role of ['teaching','non_teaching']){const key='referrals/r';const data={ownerId:'staff',assignedCounselorId:'counselor',urgency:'Urgent',reason:'SECRET'};const p=planIncomingCounselorNotifications({id:'staff',role},new Map(),new Map([[key,data]]),[key])[0];assert.equal(p.notificationType,'urgent_referral');const mail=emailReminderContent('https://example.test',p.notificationType);assert.match(mail.subject,/urgent referral/);assert.doesNotMatch(JSON.stringify(mail),/SECRET|staff|counselor-id/);}
});
test('reviewed student projection contains labels, no scores or answers; pending has none',()=>{
  const a={status:'For review',reviewed:false,reviewedByRole:'counselor',answers:['PRIVATE'],instrumentResults:{who5:{belowCutoff:true,rawScore:2},phq9:{severity:'Minimal / none',totalScore:0},gad7:{severity:'Mild'},dass21:{depression:{severity:'Normal'},anxiety:{severity:'Moderate'},stress:{severity:'Severe'}}}};
  assert.equal(studentAssessmentView(a).instrumentSeverities,undefined);
  const out=studentAssessmentView({...a,reviewed:true,status:'Approved'});
  assert.equal(out.instrumentSeverities.phq9,'Minimal / none');assert.equal(out.instrumentSeverities.who5,'Below well-being cut-off');assert.equal(out.instrumentSeverities.stress,'Severe');assert.doesNotMatch(JSON.stringify(out),/PRIVATE|rawScore|totalScore|instrumentResults/);
});
test('case reset plan preserves accounts, independent transfers, and walk-ins by default',()=>{
  const references=[{collection:'consultations',id:'c'},{collection:'individualInventory',id:'w'},{collection:'transferRequests',id:'t',status:'Pending approval',consultationId:'c'},{collection:'transferRequests',id:'keep',status:'Approved',consultationId:'c'},{collection:'notifications',id:'n',sourceType:'consultation',sourceId:'c'},{collection:'notifications',id:'walk',sourceType:'walkin',sourceId:'w'},{collection:'notificationEmailOutbox',id:'n',notificationId:'n'},{collection:'notifications',id:'account',sourceType:'account'}];
  const p=planCaseReset({references});assert.deepEqual(p.pendingTransfers,['t']);assert.deepEqual(p.notificationIds,['n']);assert.deepEqual(p.outboxIds,['n']);assert.ok(p.collections.includes('assessmentLocks'));for(const c of ['profiles','privateProfiles','counselorDirectory','individualInventory','feedback','accounts'])assert.ok(!p.collections.includes(c));assert.ok(planCaseReset({references,includeWalkIns:true}).notificationIds.includes('walk'));
});
