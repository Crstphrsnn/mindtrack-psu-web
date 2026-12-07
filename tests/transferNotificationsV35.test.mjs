import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planTransferNotifications,persistTransferNotifications} from '../server/transferNotificationsV35.mjs';
const counselor = id => ({id,role:'counselor',approval_status:'Approved',disabled:0,email_verified_at:'2026-11-01'});
const sender=counselor('sender'), receiver=counselor('receiver');
const key='transferRequests/request1';
const pending={ownerId:'student',requestedById:sender.id,targetCounselorId:receiver.id,status:'Pending approval',reason:'PRIVATE REASON'};
const cancelled={...pending,status:'Cancelled',cancelledById:receiver.id,cancellationReason:'PRIVATE DECLINE'};
const maps=(before,after)=>[new Map([[key,before?{data:before}:null]]),new Map([[key,after]]),[key]];
const plan=(actor,before,after)=>planTransferNotifications(actor,...maps(before,after));
function mock(accounts=[sender,receiver], directoryActive=true){
 const notices=new Map();
 const conn={execute:async(sql,[id])=>[accounts.filter(a=>a.id===id)]};
 const row=async(_c,collection,id)=>collection==='counselorDirectory'?{data:{active:directoryActive}}:notices.get(id)||null;
 const saveDoc=async(_c,collection,id,data)=>{assert.equal(collection,'notifications');assert.ok(!notices.has(id));notices.set(id,{data});};
 return {conn,notices,io:{row,saveDoc}};
}
test('new transfer notifies only the selected receiving counselor, without private content',()=>{
 const events=plan(sender,null,pending); assert.equal(events.length,1);assert.equal(events[0].ownerId,receiver.id);assert.equal(events[0].notificationType,'transfer_requested');assert.equal(events[0].sourceId,'request1');assert.doesNotMatch(JSON.stringify(events),/PRIVATE|studentId/);
});
test('decline notifies only original sending counselor without confidential reason',()=>{
 const events=plan(receiver,pending,cancelled);assert.equal(events.length,1);assert.equal(events[0].ownerId,sender.id);assert.equal(events[0].notificationType,'transfer_declined');assert.doesNotMatch(JSON.stringify(events),/PRIVATE/);
});
test('no notice on duplicate updates, withdrawals, approval, delete or unauthorized actors',()=>{
 for(const [actor,before,after] of [[receiver,cancelled,cancelled],[sender,pending,{...cancelled,cancelledById:sender.id}],[receiver,pending,{...pending,status:'Approved'}],[receiver,pending,null],[counselor('other'),pending,cancelled],[{...sender,role:'student'},null,pending],[{...sender,disabled:1},null,pending]]) assert.deepEqual(plan(actor,before,after),[]);
});
test('invalid target cannot create a notification or silently accept request',()=>{
 assert.throws(()=>plan(sender,null,{...pending,targetCounselorId:sender.id}),{code:'transfer/invalid-recipient'});
});
test('atomic writer stores valid in-app fields and preserves read flag on retry',async()=>{
 const m=mock();const args=[m.conn,sender,...maps(null,pending),m.io];assert.equal(await persistTransferNotifications(...args),1);const n=[...m.notices.values()][0].data;assert.equal(n.targetPath,'/transfers');assert.equal(n.sourceType,'transfer');assert.equal(n.read,false);n.read=true;assert.equal(await persistTransferNotifications(...args),0);assert.equal(n.read,true);assert.equal(m.notices.size,1);
 assert.equal(await persistTransferNotifications(m.conn,receiver,...maps(pending,cancelled),m.io),1);assert.equal(m.notices.size,2);
});
test('inactive or unverified target rejected; inactive former requester does not block decline',async()=>{
 for(const m of [mock([sender]),mock([sender,{...receiver,email_verified_at:null}]),mock([sender,receiver],false)]) await assert.rejects(persistTransferNotifications(m.conn,sender,...maps(null,pending),m.io),{code:'transfer/invalid-recipient'});
 const m=mock([receiver]);assert.equal(await persistTransferNotifications(m.conn,receiver,...maps(pending,cancelled),m.io),0);
});
test('server wires notification writes inside commit and limits them to changed docs; UI selects matching authorized tab',()=>{
 const app=readFileSync(new URL('../server/app.js',import.meta.url),'utf8');const page=readFileSync(new URL('../src/pages/counselor/CounselorTransfers.jsx',import.meta.url),'utf8');assert.match(app,/await persistTransferNotifications\(conn,req.user,beforeMap,afterMap,sorted.filter\(key => operations.some/);assert.match(page,/row.id === id && \(row.requestedById === user.id \|\| row.targetCounselorId === user.id\)/);assert.match(page,/setActiveTab\(transfer.status !== PENDING_STATUS \? "history" : transfer.requestedById === user.id \? "outgoing" : "incoming"\)/);
});
