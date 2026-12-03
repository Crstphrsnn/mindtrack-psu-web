import test from 'node:test';
import assert from 'node:assert/strict';
import { isCollegeCounselorStudent as visible } from '../src/utils/collegeCounselorStudentAccess.mjs';
import { permitted } from '../server/security.js';

const colleges = [
 'College of Teacher Education',
 'College of Hospitality and Tourism Management',
 'College of Business and Public Administration',
 'College of Industrial Technology',
 'College of Computing Sciences',
 'College of Arts, Sciences and Letters',
];
const counselor = (college,i) => ({id:`c${i}`,role:'counselor',department:college});
const student = (college,i) => ({id:`s${i}`,role:'student',department:college,assignedCounselorId:`c${i}`,approvalStatus:'Approved'});
for (let i=0;i<colleges.length;i++) {
  test(`only student from own college is visible (${colleges[i]})`,()=>{
    const c=counselor(colleges[i],i);
    assert.equal(visible(student(colleges[i],i),c),true);
    for (let j=0;j<colleges.length;j++) if (j!==i) assert.equal(visible(student(colleges[j],j),c),false);
    for (const role of ['counselor','teaching','non_teaching','super_admin']) assert.equal(visible({...student(colleges[i],i),role},c),false);
    assert.equal(visible({...student(colleges[i],i),assignedCounselorId:'someone-else'},c),false);
  });
}
test('case and whitespace in college names are normalized; empty/missing college rejected',()=>{
  const c=counselor(colleges[0],0);
  assert.equal(visible({...student(colleges[0],0),department:` ${colleges[0].toUpperCase()} `},c),true);
  assert.equal(visible({...student(colleges[0],0),department:''},c),false);
  assert.equal(visible(student(colleges[0],0),{...c,department:''}),false);
  assert.equal(visible({...student(colleges[0],0),approvalStatus:'Pending approval'},c),false);
  assert.equal(visible({...student(colleges[0],0),disabled:true},c),false);
});
test('backend profile and privateProfile reads enforce same college, role and counselor',async()=>{
 const self={id:'c0',role:'counselor',approval_status:'Approved',email_verified_at:new Date(),disabled:0};
 const docs={
   'profiles/c0': {...counselor(colleges[0],0),name:'counselor'},
   'profiles/s0': student(colleges[0],0),
   'profiles/s1': student(colleges[1],0),
   'profiles/t0': {...student(colleges[0],0),id:'t0',role:'teaching'},
 };
 const lookup=async (c,id)=>docs[`${c}/${id}`]?{data:docs[`${c}/${id}`]}:null;
 for (const resource of ['profiles','privateProfiles']) {
   for (const [id,expected] of [['s0',true],['s1',false],['t0',false]]) {
     const access=await permitted({conn:null,user:self,collection:resource,id,action:'read',before:{},after:null,lookup});
     assert.equal(access,expected,`${resource} ${id}`);
   }
 }
});
test('super admin can still read all college profiles and counselor can read own',async()=>{
 const admin={id:'root',role:'super_admin',approval_status:'Approved',email_verified_at:new Date(),disabled:0};
 const counselorUser={id:'c0',role:'counselor',approval_status:'Approved',email_verified_at:new Date(),disabled:0};
 const lookup=async()=>null;
 for (const resource of ['profiles','privateProfiles']) {
   assert.equal(await permitted({user:admin,collection:resource,id:'outsider',action:'read',before:{},lookup}),true);
   assert.equal(await permitted({user:counselorUser,collection:resource,id:'c0',action:'read',before:{},lookup}),true);
 }
});
