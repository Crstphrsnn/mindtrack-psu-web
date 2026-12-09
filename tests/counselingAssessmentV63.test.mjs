import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNSELING_CONCERNS, counselingUrgencyForConcern, counselingUrgencyLabel, isRoleConflictRelevantConcern } from '../src/config/counselingUrgency.js';
import { addAssessmentMonth, assessmentNextEligibleMillis } from '../src/utils/assessmentCooldown.mjs';
import { preferredCounselorLabel } from '../src/utils/preferredCounselorLabel.mjs';
import { permitted } from '../server/security.js';
const student={id:'student',role:'student',approval_status:'Approved',email_verified_at:'2026-01-01',disabled:0};
const lookup=async c=>c==='counselorDirectory'?{data:{active:true}}:null;
test('new concern choices have correct urgency and both split concerns retain conflict checks',async()=>{
 for(const [category,urgent,conflict] of [['Self harm thoughts/behavior',true,false],['Sexual assault',true,false],['Peer/friends concern',false,false],['Academic concern',false,true],['Teacher/school concern',false,true]]){
  assert.ok(COUNSELING_CONCERNS.some(c=>c.value===category));
  assert.equal(counselingUrgencyForConcern(category),urgent?'Urgent':'Standard');
  assert.equal(isRoleConflictRelevantConcern(category),conflict);
  const after={ownerId:'student',assignedCounselorId:'c',preferredCounselorId:'c',status:'Pending approval',category,urgencyLevel:urgent?'Urgent':'Standard',urgencyRank:urgent?2:1,roleConflictChecked:conflict,roleConflictDeclared:false};
  const check=after=>permitted({user:student,collection:'consultations',id:'case',action:'create',after,lookup});
  assert.equal(await check(after),true);
  assert.equal(await check({...after,urgencyRank:urgent?1:2}),false);
  if(conflict) assert.equal(await check({...after,roleConflictChecked:false}),false);
 }
});
test('display labels and preferred counselor use actual name and college abbreviation',()=>{
 assert.equal(counselingUrgencyLabel('Urgent'),'For urgent counseling');
 assert.equal(counselingUrgencyLabel('Standard'),'For counseling');
 for(const [department,code] of [['College of Business and Public Administration','CBPA'],['College of Computing Sciences','CCS'],['College of Teacher Education','CTE']]) assert.equal(preferredCounselorLabel({department,name:'Sample Full Name'}),`${code} (Sample Full Name)`);
});
test('calendar month clamps end of month and handles leap year',()=>{
 assert.equal(new Date(addAssessmentMonth('2026-01-31T12:00:00Z')).toISOString(),'2026-02-28T12:00:00.000Z');
 assert.equal(new Date(addAssessmentMonth('2028-01-31T12:00:00Z')).toISOString(),'2028-02-29T12:00:00.000Z');
 assert.equal(new Date(addAssessmentMonth('2026-12-09T12:00:00Z')).toISOString(),'2027-01-09T12:00:00.000Z');
});
test('previous 14-day locks are extended without shortening longer explicit locks',()=>{
 const concludedAt='2026-12-09T12:00:00Z';
 assert.equal(assessmentNextEligibleMillis({concludedAt,nextEligibleAt:'2026-12-23T12:00:00Z'}),Date.parse('2027-01-09T12:00:00Z'));
 assert.equal(assessmentNextEligibleMillis({concludedAt,nextEligibleAt:'2027-02-01T12:00:00Z'}),Date.parse('2027-02-01T12:00:00Z'));
 assert.ok(Number.isNaN(assessmentNextEligibleMillis({})));
});
test('server refuses a new assessment lock after two weeks but before one month',async()=>{
 const now=Date.now();
 const before={ownerId:'student',status:'Cooldown',concludedAt:new Date(now-20*86400000).toISOString(),nextEligibleAt:new Date(now-6*86400000).toISOString(),earlyReassessmentAllowed:false};
 const after={...before,status:'Active',latestAssessmentId:'next',nextEligibleAt:null};
 const check=(before,after)=>permitted({user:student,collection:'assessmentLocks',id:'student',action:'update',before,after,lookup});
 assert.equal(await check(before,after),false);
 const older={...before,concludedAt:new Date(now-40*86400000).toISOString()};
 assert.equal(await check(older,{...older,status:'Active',latestAssessmentId:'next',nextEligibleAt:null}),true);
});
