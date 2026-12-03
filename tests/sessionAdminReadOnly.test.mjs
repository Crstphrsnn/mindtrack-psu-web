import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permitted } from '../server/security.js';
import { presentDocumentForUser, adminAssessmentView } from '../server/adminAssessmentView.js';
import { COLLEGE_OPTIONS, collegePrograms, canonicalCollegeName } from '../src/config/collegeRoster.js';
import { isCollegeCounselorStudent } from '../src/utils/collegeCounselorStudentAccess.mjs';

const admin={ id:'super',role:'super_admin',approval_status:'Approved',disabled:0,email_verified_at:new Date().toISOString() };
const counselor={ ...admin,id:'c1',role:'counselor' };
const student={ ...admin,id:'s1',role:'student' };
const docs={
  'profiles/s1':{role:'student',ownerId:'s1',assignedCounselorId:'c1',department:'College of Computing Sciences'},
  'profiles/c1':{role:'counselor',department:'College of Computing Sciences'},
  'consultations/r1':{id:'r1',ownerId:'s1',assignedCounselorId:'c1'},
  'counselingSessions/a1':{consultationId:'r1',ownerId:'s1'},
  'referrals/ref1':{ownerId:'staff1',assignedCounselorId:'c1'},
};
const lookup=async(c,id)=>docs[`${c}/${id}`] ? {id,data:docs[`${c}/${id}`]}:null;
const decision=(u,collection,action,before,after,id='r1')=>permitted({user:u,conn:{},collection,action,id,before,after,lookup});

test('Super Admin can read assessments/consultations/referrals but never change their status',async()=>{
  for(const [collection,id,data] of [
    ['assessments','a2',{ownerId:'s1',status:'For review'}],
    ['consultations','r1',docs['consultations/r1']],
    ['referrals','ref1',docs['referrals/ref1']],
  ]) {
    assert.equal(await decision(admin,collection,'read',data,null,id),true,`${collection} read`);
    assert.equal(await decision(admin,collection,'update',data,{...data,status:'Scheduled',counselorRemarks:'forged'},id),false,`${collection} update`);
    assert.equal(await decision(admin,collection,'delete',data,null,id),false,`${collection} delete`);
  }
});
test('Super Admin cannot change counseling session remarks, session notes, or referral private notes',async()=>{
  for(const [collection,id,data] of [
    ['counselingSessions','a1',docs['counselingSessions/a1']],
    ['sessionNotes','a1',{sessionId:'a1'}],
    ['counselingNotes','r1',{consultationId:'r1'}],
    ['referralNotes','ref1',{referralId:'ref1'}],
    ['counselingActiveLocks','s1',{ownerId:'s1',consultationId:'r1'}],
    ['counselingScheduleSlots','slot1',{consultationId:'r1'}],
    ['assessmentLocks','s1',{ownerId:'s1',status:'Active'}],
  ]) {
    assert.equal(await decision(admin,collection,'update',data,{...data,remarks:'not allowed'},id),false,`${collection} update`);
  }
});
test('Assigned counselors retain authorized status updates',async()=>{
  const assessment={ownerId:'s1',status:'For review'};
  assert.equal(await decision(counselor,'assessments','update',assessment,{...assessment,status:'Counseling is optional'},'a2'),true);
  const consultation=docs['consultations/r1'];
  assert.equal(await decision(counselor,'consultations','update',consultation,{...consultation,status:'Scheduled for counseling'},'r1'),true);
  const referral=docs['referrals/ref1'];
  assert.equal(await decision(counselor,'referrals','update',referral,{...referral,status:'In progress'},'ref1'),true);
});
test('Admin assessment API redacts raw answers and remarks, keeps only score & severity',()=>{
  const document={ownerId:'s1',ownerName:'Example Student',priority:'Mild',status:'For review',notes:'PRIVATE',counselorRemarks:'PRIVATE',answers:{1:'PRIVATE'},instrumentResults:{who5:{percentageScore:80,answers:[1,2]},phq9:{totalScore:7,answers:[2]},dass21:{depression:{adjustedScore:8,items:[1]}}}};
  const projected=presentDocumentForUser(admin,'assessments',document);
  assert.equal(projected.priority,'Mild');
  assert.equal(projected.instrumentResults.who5.percentageScore,80);
  assert.equal(projected.instrumentResults.phq9.totalScore,7);
  assert.equal(projected.instrumentResults.dass21.depression.adjustedScore,8);
  assert.equal(JSON.stringify(projected).includes('PRIVATE'),false);
  assert.equal(JSON.stringify(projected).includes('answers'),false);
  assert.deepEqual(presentDocumentForUser(counselor,'assessments',document),document);
  assert.deepEqual(adminAssessmentView(null),null);
});
test('New college name is visible; legacy names still map to current college programs',()=>{
  const current='College of Tourism and Hospitality Management';
  const old='College of Hospitality and Tourism Management';
  assert.ok(COLLEGE_OPTIONS.includes(current));
  assert.ok(!COLLEGE_OPTIONS.includes(old));
  assert.equal(canonicalCollegeName(old),current);
  assert.ok(collegePrograms(current).includes('Bachelor of Science in Tourism Management'));
  assert.ok(collegePrograms(old).includes('Bachelor of Science in Tourism Management'));
});
test('Old college student and new-name counselor still match assignment',()=>{
  assert.equal(isCollegeCounselorStudent({id:'s',role:'student',department:'College of Hospitality and Tourism Management',assignedCounselorId:'c'}, {id:'c',role:'counselor',department:'College of Tourism and Hospitality Management'}),true);
});
test('Student view explicitly shows safe session remarks field; counselor keeps private notes separate',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const history=app.match(/function StudentCounselingSessionHistory\([\s\S]*?function StudentHistory\(/)?.[0];
  assert.ok(history);
  assert.ok(history.includes('session.counselorRemarks || session.remarks'));
  assert.ok(history.includes('consultation.counselorRemarks'));
  assert.ok(!history.includes('getSessionPrivateNotes('));
});
test('Student My Requests mounts session history for scheduled cases and all follow-ups',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const studentPage=app.split('function Consultations()')[1]?.split('function ReferralPrivateCounselingNotes')[0];
  assert.ok(studentPage?.includes('<StudentCounselingSessionHistory consultationId={row.id} consultation={row} />'));
  assert.ok(app.includes('Session {session.sessionLabel ||'));
});
test('Super Admin counseling screen hides edit/save and displays a read-only explanation',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  const management=app.split('function CounselingRequestsManagement()')[1];
  assert.ok(management?.includes('user.role === "super_admin" ||'));
  assert.ok(management?.includes('Super Admin may review counseling details, status and remarks'));
  assert.ok(management?.includes('{!isSuperAdmin && (<div className="counseling-counselor-only-actions"'));
});
test('Both assessment read endpoints apply server-side projection',()=>{
  const server=readFileSync(new URL('../server/app.js',import.meta.url),'utf8');
  assert.ok(server.includes('res.json(found ? { ...found, data: presentDocumentForUser(req.user, collection, found.data) }'));
  assert.ok(server.includes('data:presentDocumentForUser(req.user,collection,data)'));
});

test('Super Admin cannot access private counselor notes through direct API authorization', async () => {
  for (const [collection,id,data] of [
    ['counselingNotes','r1',{consultationId:'r1',ownerId:'s1',caseHistory:'CONFIDENTIAL'}],
    ['sessionNotes','a1',{sessionId:'a1',observation:'CONFIDENTIAL'}],
    ['referralNotes','ref1',{referralId:'ref1',caseHistory:'CONFIDENTIAL'}],
  ]) {
    assert.equal(await decision(admin,collection,'read',data,null,id),false,`${collection} admin read`);
    assert.equal(await decision(admin,collection,'create',null,data,id),false,`${collection} admin create`);
    assert.equal(await decision(admin,collection,'update',data,{...data,caseHistory:'changed'},id),false,`${collection} admin write`);
    assert.equal(await decision(counselor,collection,'read',data,null,id),true,`${collection} assigned counselor read`);
  }
});

test('Super Admin can view profiles but cannot update or delete profiles or assessment progress', async () => {
  const profile=docs['profiles/s1'];
  assert.equal(await decision(admin,'profiles','read',profile,null,'s1'),true);
  assert.equal(await decision(admin,'profiles','update',profile,{...profile,department:'Changed'},'s1'),false);
  assert.equal(await decision(admin,'profiles','delete',profile,null,'s1'),false);
  assert.equal(await decision(admin,'privateProfiles','update',{ownerId:'s1'},{ownerId:'s1',phoneNumber:'changed'},'s1'),false);
  assert.equal(await decision(admin,'assessmentProgress','delete',{ownerId:'s1'},null,'s1'),false);
});

test('Read endpoints sanitize legacy embedded private counseling notes for Super Admin and student', () => {
  const data={ownerId:'s1',status:'Scheduled',counselorRemarks:'Attend tomorrow',privateNotes:{caseHistory:'PRIVATE'},nested:{observation:'PRIVATE',sessionSummary:'PRIVATE'},sessions:[{caseHistory:'PRIVATE',counselorRemarks:'Safe'}]};
  for (const actor of [admin,student]) {
    for (const collection of ['consultations','counselingSessions']) {
      const exposed=presentDocumentForUser(actor,collection,data);
      assert.equal(exposed.counselorRemarks,'Attend tomorrow');
      assert.equal(exposed.status,'Scheduled');
      assert.equal(JSON.stringify(exposed).includes('PRIVATE'),false);
      assert.equal(exposed.sessions[0].counselorRemarks,'Safe');
    }
  }
  assert.equal(JSON.stringify(presentDocumentForUser(counselor,'counselingSessions',data)).includes('PRIVATE'),false);
});

test('Super Admin user profile does not load or display private counseling notes', () => {
  const profile=readFileSync(new URL('../src/services/profileService.js',import.meta.url),'utf8');
  const component=readFileSync(new URL('../src/components/UserProfileFullScreen.jsx',import.meta.url),'utf8');
  assert.ok(profile.includes('self.role !== "counselor" || profile.assignedCounselorId !== self.id ? Promise.resolve(null)'));
  assert.ok(profile.includes('self.role === "super_admin" ? [] :'));
  assert.ok(component.includes('isCurrentAssignedCounselor && selectedHistoryNote &&'));
  assert.ok(component.includes('isCurrentAssignedCounselor && selectedHistoryFollowupId === session.id &&'));
  assert.ok(component.includes('!selectedHistoryFollowupId || !isCurrentAssignedCounselor'));
});

test('Admin account approval and counselor transfers remain separate authorized workflows', async () => {
  assert.equal(await decision(admin,'transferRequests','create',null,{ownerId:'s1',requestedById:'super',targetCounselorId:'c1'},'t1'),true);
  const server=readFileSync(new URL('../server/app.js',import.meta.url),'utf8');
  assert.ok(server.includes("app.post('/api/accounts/:id/approve',requireSession,requireAdmin"));
  assert.ok(server.includes('counselorCollegeAliases(department)'));
});

test('Generic writes cannot perform partial transfer; dedicated server endpoint is required', async () => {
  const transfer={ownerId:'s1',consultationId:'r1',status:'Approved',approvedById:'super',targetCounselorId:'c2'};
  const transferLookup=async (collection,id) => collection==='transferRequests' && id==='transfer1'
    ? {id,data:transfer} : lookup(collection,id);
  const profile=docs['profiles/s1'];
  const updatedProfile={...profile,assignedCounselorId:'c2',lastTransferRequestId:'transfer1',updatedAt:'new'};
  const base={user:admin,conn:{},action:'update',lookup:transferLookup};
  assert.equal(await permitted({...base,collection:'profiles',id:'s1',before:profile,after:updatedProfile}),false);
  assert.equal(await permitted({...base,collection:'profiles',id:'s1',before:profile,after:{...updatedProfile,department:'Wrong'}}),false);
  const consultation=docs['consultations/r1'];
  const updatedCase={...consultation,assignedCounselorId:'c2',lastTransferRequestId:'transfer1',transferStatus:'Approved'};
  assert.equal(await permitted({...base,collection:'consultations',id:'r1',before:consultation,after:updatedCase}),false);
  assert.equal(await permitted({...base,collection:'consultations',id:'r1',before:consultation,after:{...updatedCase,status:'Terminated'}}),false);
  assert.ok(readFileSync(new URL('../server/app.js',import.meta.url),'utf8').includes("app.post('/api/transfers/apply',requireSession"));
  const forgedLookup=async () => ({data:{...transfer,approvedById:'c1'}});
  assert.equal(await permitted({...base,lookup:forgedLookup,collection:'consultations',id:'r1',before:consultation,after:updatedCase}),false);
});
