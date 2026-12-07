import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permitted, COLLECTIONS } from '../server/security.js';

const read = path => readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const counselor=id=>({id,role:'counselor',approval_status:'Approved',email_verified_at:'2026-11-24',disabled:0});
const admin={id:'admin',role:'super_admin',approval_status:'Approved',email_verified_at:'2026-11-24',disabled:0};
const staff={id:'staff',role:'teaching',approval_status:'Approved',email_verified_at:'2026-11-24',disabled:0};
const student={id:'s1',role:'student',approval_status:'Approved',email_verified_at:'2026-11-24',disabled:0};
const data=new Map([
  ['profiles/s1',{role:'student',name:'Student Sample',assignedCounselorId:'cit',department:'College of Computing Sciences'}],
  ['profiles/ccs',{role:'counselor',department:'College of Computing Sciences'}],
  ['profiles/cit',{role:'counselor',department:'College of Industrial Technology'}],
]);
const valid={studentId:'s1',createdById:'ccs',createdAt:'2026-11-24T00:00:00Z',updatedAt:'2026-11-24T00:00:00Z',
 studentName:'Student Sample',program:'BSIT',status:'For referral',date:'',time:'',sessionNumber:0,sessionHistory:[{status:'For referral',date:'',time:'',sessionNumber:0,createdAt:'2026-11-24T00:00:00Z'}],caseHistory:'PRIVATE',sessionSummary:'PRIVATE',counselorObservation:'SECRET',recommendations:'PRIVATE'};
const allowed=(user,action,before,after,id='i1')=>permitted({user,action,before,after,collection:'individualInventory',id,
 lookup:async(collection,id)=>data.has(`${collection}/${id}`)?{id,data:data.get(`${collection}/${id}`)}:null});

test('Inventory restricts non-counselors while permitting redacted admin reading',async()=>{
  assert.equal(COLLECTIONS.has('individualInventory'),true);
  for(const account of [admin,staff,student]) {
    assert.equal(await allowed(account,'read',valid,null),account.role==='super_admin');
    assert.equal(await allowed(account,'create',null,{...valid,createdById:account.id}),false);
    assert.equal(await allowed(account,'update',valid,{...valid,studentName:'Changed'}),false);
  }
});
test('Transferred inventory follows assigned counselor and is no longer exposed to former counselor',async()=>{
  assert.equal(await allowed(counselor('ccs'),'read',valid,null),false);
  assert.equal(await allowed(counselor('ccs'),'update',valid,{...valid,caseHistory:'Tamper'}),false);
  assert.equal(await allowed(counselor('cit'),'read',valid,null),true);
  assert.equal(await allowed(counselor('cit'),'update',valid,{...valid,caseHistory:'New current counselor note'}),true);
  assert.equal(await allowed(counselor('other'),'read',valid,null),false);
  assert.equal(await allowed(counselor('cit'),'delete',valid,null),false);
});
test('Cannot forge a linked inventory entry for an unassigned student',async()=>{
  assert.equal(await allowed(counselor('ccs'),'create',null,{...valid}),false);
  assert.equal(await allowed(counselor('cit'),'create',null,{...valid,createdById:'cit'}),true);
  assert.equal(await allowed(counselor('cit'),'create',null,{...valid,createdById:'cit',illegalField:'oops'}),false);
  assert.equal(await allowed(counselor('cit'),'create',null,{...valid,createdById:'cit',caseHistory:'x'.repeat(5001)}),false);
});
test('Manual records are owned by counselor and cannot be reassigned by editing studentId',async()=>{
  const manual={...valid,studentId:'',createdById:'ccs'};
  assert.equal(await allowed(counselor('ccs'),'create',null,manual),true);
  assert.equal(await allowed(counselor('ccs'),'read',manual,null),true);
  assert.equal(await allowed(counselor('cit'),'read',manual,null),false);
  assert.equal(await allowed(counselor('ccs'),'update',manual,{...manual,studentId:'s1'}),false);
  assert.equal(await allowed(counselor('ccs'),'update',manual,{...manual,studentName:'Updated Name'}),true);
});
test('Inventory sidebar, role-scoped routes, linked profiles, filters and counseling notes are available',()=>{
  const layout=read('src/components/Layout.jsx'),app=read('src/App.jsx'),page=read('src/pages/counselor/IndividualInventory.jsx');
  assert.match(layout,/"\/individual-inventory", "Walk-in Counseling"/);
  assert.match(app,/path="\/individual-inventory"/);
  assert.match(app,/allowedRoles=\{\["counselor", "super_admin"\]\}/);
  for(const text of ['New Entry','My Entries','Program Filtering','Sort By','Case History','Summary of Counseling Sessions',"Counselor's Observation",'Recommendations']) assert.ok(page.includes(text),text);
});
test('Referrals keep recommendations on counselor side, and management has filters and saved modal',()=>{
  const app=read('src/App.jsx'),svc=read('src/services/referralService.js');
  const staff=app.slice(app.indexOf('function Referrals()'),app.indexOf('// =====================================================\n//',app.indexOf('function Referrals()')+50));
  assert.match(staff,/mindtrack-referral-management-filters/);
  assert.match(staff,/managementFilters/);
  assert.match(staff,/referralSavedModal/);
  assert.doesNotMatch(staff,/value=\{form\.recommendation\}/);
  assert.match(app,/function ReferralPrivateCounselingNotes/);
  assert.match(app,/setNotes\(/);
  assert.doesNotMatch(svc,/recommendation: String\(form\?\.recommendation/);
});
test('Reports dark-mode counts are explicitly visible and mobile viewport remains adaptive',()=>{
  const css=read('src/styles.css');
  assert.match(css, /:root\[data-theme="dark"\] \.analytics-bar-value/);
  assert.match(css, /\.analytics-chart-row b/);
  assert.match(read('index.html'),/name="viewport" content="width=device-width, initial-scale=1\.0"/);
});
