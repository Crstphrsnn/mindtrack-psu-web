import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {INVENTORY_STATUSES,APPOINTMENT_STATUSES,inventoryTransition,validateInventoryTransition} from '../src/utils/inventoryStatus.mjs';
import {permitted} from '../server/security.js';
import {walkInIsActiveV19} from '../server/walkInAutoLinkV19.mjs';
const at=new Date().toISOString();
const date=new Date(Date.now()+86400000*2).toISOString().slice(0,10);
const appointment={date,time:'10:00'};
const legacy=status=>({status,date:status==='Scheduled for counseling'?date:'',time:status==='Scheduled for counseling'?'10:00':'',sessionNumber:status==='Scheduled for counseling'?1:0,sessionHistory:[{status,date:status==='Scheduled for counseling'?date:'',time:status==='Scheduled for counseling'?'10:00':'',sessionNumber:status==='Scheduled for counseling'?1:0,createdAt:at}]});
const counselor={id:'c1',role:'counselor',approval_status:'Approved',disabled:false,email_verified_at:at};
const record={studentId:'',createdById:'c1',studentName:'Example Student'};
const check=(action,before,after)=>permitted({user:counselor,collection:'individualInventory',id:'i1',action,before,after,lookup:async()=>null});
test('only the four requested statuses may be newly selected or saved',async()=>{
  assert.deepEqual(INVENTORY_STATUSES,['Rescheduled','Follow-up Counseling','For referral','Terminated']);
  assert.deepEqual(APPOINTMENT_STATUSES,['Rescheduled','Follow-up Counseling']);
  for(const status of INVENTORY_STATUSES){
    const next=inventoryTransition(null,{status,...(APPOINTMENT_STATUSES.includes(status)?appointment:{})},at);
    assert.equal(next.status,status);
    assert.equal(validateInventoryTransition(null,next),true);
    assert.equal(await check('create',null,{...record,...next}),true);
  }
  for(const status of ['Pending approval','Scheduled for counseling','']){
    assert.throws(()=>inventoryTransition(null,{status,...appointment},at));
    assert.equal(await check('create',null,{...record,...legacy(status)}),false);
  }
});
test('legacy entries stay readable, are not silently changed, and can transition with history intact',async()=>{
  for(const status of ['Pending approval','Scheduled for counseling']){
    const before={...record,...legacy(status)};
    const frozen=JSON.stringify(before);
    assert.equal(await check('read',before,null),true);
    assert.equal(await check('update',before,{...before}),false);
    assert.throws(()=>inventoryTransition(before,{status:''},at));
    const next={...before,...inventoryTransition(before,{status:'Rescheduled',...appointment},at)};
    assert.equal(await check('update',before,next),true);
    assert.deepEqual(next.sessionHistory.slice(0,-1),before.sessionHistory);
    assert.equal(JSON.stringify(before),frozen);
    assert.equal(walkInIsActiveV19(before),true);
  }
});
test('first recorded follow-up and later follow-up keep coherent numbering',()=>{
  const initial=inventoryTransition(null,{status:'Follow-up Counseling',...appointment},at);
  assert.equal(initial.sessionNumber,1);
  const later=inventoryTransition(initial,{status:'Follow-up Counseling',date,time:'11:00'},at);
  assert.equal(later.sessionNumber,2);
  assert.equal(validateInventoryTransition(initial,later),true);
  assert.throws(()=>inventoryTransition(null,{status:'Rescheduled'},at));
  assert.throws(()=>inventoryTransition(null,{status:'Follow-up Counseling'},at));
  const ended=inventoryTransition(later,{status:'Terminated'},at);
  assert.equal(ended.date,'');
  assert.equal(ended.time,'');
  assert.equal(walkInIsActiveV19(ended),false);
});
test('editor uses required explicit selection and no removed status as default',()=>{
  const source=readFileSync(new URL('../src/pages/counselor/IndividualInventory.jsx',import.meta.url),'utf8');
  assert.match(source,/Select Status<select required value=\{form.status\}/);
  assert.match(source,/<option value="" disabled hidden>Select counseling status/);
  assert.match(source,/INVENTORY_STATUSES.map\(v=>/);
  assert.match(source,/status: INVENTORY_STATUSES.includes\(entry.status\) \? entry.status : ''/);
  assert.doesNotMatch(source,/status:'Pending approval'/);
});
