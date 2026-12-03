import { queueApprovalEmail, APPROVAL_OUTBOX } from '../server/accountApprovalEmailV56.mjs';
import { queueRejectionEmail, REJECTION_REASON } from '../server/accountRejectionV25.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { listActiveAdminAccounts, projectActiveAccountRows, profileIdentityIssue, ACTIVE_ACCOUNT_ROWS_SQL, ORPHAN_PROFILE_COUNT_SQL } from '../server/accountApprovalV24.mjs';
const read = path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const account = (id,overrides={}) => ({id,email:`${id}@psu.edu.ph`,role:'teaching',approval_status:'Pending approval',disabled:0,email_verified_at:new Date('2026-11-28'),...overrides});
const raw = (a,profile={email:a.email,role:a.role,name:'Same Name'})=>({...a,account_id:a.id,profile_id:a.id,profile_data:profile});

test('canonical account ID and status override legacy JSON ID, disabled flag and stale approval',()=>{
  const a=account('real'); const {rows,issues}=projectActiveAccountRows([raw(a,{id:'old-firebase-id',name:'Example',role:a.role,email:a.email,disabled:true,approvalStatus:'Approved',password_hash:'secret',privateNotes:'secret'})]);
  assert.equal(rows[0].id,'real'); assert.equal(rows[0].approvalStatus,'Pending approval'); assert.equal(rows[0].disabled,false);
  assert.equal(rows[0].emailVerified,true); assert.ok(!JSON.stringify(rows).includes('secret')); assert.equal(issues.identityMismatch,0);
});
test('same-name registrations remain independent and have real unique IDs',()=>{
  const {rows}=projectActiveAccountRows([raw(account('one')),raw(account('two'))]);
  assert.deepEqual(rows.map(r=>r.id),['one','two']); assert.equal(rows[0].name,rows[1].name);
});
test('rejected and disabled accounts stay hidden even when the profile status is pending',()=>{
  const {rows}=projectActiveAccountRows([raw(account('rejected',{approval_status:'Rejected'})),raw(account('disabled',{disabled:1})),raw(account('approved',{approval_status:'Approved'}))]);
  assert.deepEqual(rows.map(r=>r.id),['approved']);
});
test('missing or inconsistent profile is excluded, counted, not reconstructed by matching a name or email',()=>{
  const a=account('one'); const {rows,issues}=projectActiveAccountRows([{...raw(a),profile_id:null,profile_data:null},raw(account('two'),{email:'other@psu.edu.ph',role:'teaching'}),raw(account('three'),'{bad json')],4);
  assert.equal(rows.length,0);assert.deepEqual(issues,{orphanProfiles:4,missingProfile:2,identityMismatch:1});
  assert.equal(profileIdentityIssue(a,{email:a.email.toUpperCase(),role:a.role}),'');
});
test('list reads account/profile join and orphan aggregate, no password or token columns',async()=>{
  const calls=[];const conn={execute:async sql=>{calls.push(sql);return sql===ACTIVE_ACCOUNT_ROWS_SQL?[[raw(account('real',{email_verified_at:null}))]]:[[{count:2}]];}};
  const result=await listActiveAdminAccounts(conn);
  assert.deepEqual(calls,[ACTIVE_ACCOUNT_ROWS_SQL,ORPHAN_PROFILE_COUNT_SQL]);assert.match(calls[0],/d\.id=a\.id/);assert.match(calls[0],/a\.disabled=0 AND a\.approval_status IN/);
  assert.doesNotMatch(calls[0],/password_hash|token_hash/);assert.equal(result.rows[0].emailVerified,false);assert.equal(result.issues.orphanProfiles,2);
});

// Run the real Express route callbacks with a transactional in-memory DB double.
// This tests route decisions and writes, not MySQL SQL execution or HTTP middleware.
function harness(target, profile, extra={}) {
  const db={accounts:new Map([[target.id,{...target}],...(extra.accounts||[])]),docs:new Map([[`profiles/${target.id}`,profile],...(extra.docs||[])]),sessions:new Set([target.id])};
  const calls=[];const handlers=new Map();const app={get:(path,...args)=>handlers.set(path,args),post:(path,...args)=>handlers.set(path,args)};
  const conn={execute:async(sql,args=[])=>{
    calls.push(sql); const id=args[0];
    if(sql.startsWith('SELECT * FROM accounts WHERE id='))return [[db.accounts.get(id)].filter(Boolean)];
    if(sql.includes('FROM counselor_assignments WHERE active_department IN'))return [extra.assignments||[]];
    if(sql.startsWith('SELECT counselor_id FROM counselor_assignments WHERE counselor_id='))return [[]];
    if(sql.startsWith('INSERT INTO counselor_assignments')||sql.startsWith('UPDATE counselor_assignments'))return [{affectedRows:1}];
    if(sql.startsWith("UPDATE accounts SET approval_status='Approved'")){db.accounts.get(id).approval_status='Approved';return [{affectedRows:1}];}
    if(sql.startsWith("UPDATE accounts SET approval_status='Rejected'")){if(!extra.badSchema){Object.assign(db.accounts.get(id),{approval_status:'Rejected',disabled:1});}return [{affectedRows:1}];}
    if(sql.startsWith('DELETE FROM auth_tokens'))return [{affectedRows:1}];
    if(sql.startsWith('DELETE FROM sessions')){db.sessions.delete(id);return [{affectedRows:1}];}
    throw Error(`Unexpected SQL: ${sql}`);
  }};
  const transaction=async cb=>{const snapshot=structuredClone(db);try{return await cb(conn);}catch(e){Object.assign(db,snapshot);throw e;}};
  const row=async(_conn,c,id)=>{const data=db.docs.get(`${c}/${id}`);return data?{data,id,version:1}:null;};
  const saveDoc=async(_conn,c,id,data)=>{db.docs.set(`${c}/${id}`,structuredClone(data));};
  const source=read('server/app.js');const getter=source.slice(source.indexOf('async function getAccountById('),source.indexOf('async function userView('));
  const routes=source.slice(source.indexOf('// V24: Admin lists'),source.indexOf('const SERVER_TIMESTAMP'));
  const requireSession=()=>{},requireAdmin=()=>{};const reconciled=[];
  vm.runInNewContext(getter+routes,{app,requireSession,requireAdmin,pool:conn,listActiveAdminAccounts,profileIdentityIssue,transaction,row,saveDoc,
    str:(s,max)=>String(s||'').trim().slice(0,max),httpError:(status,code,message)=>Object.assign(new Error(message),{status,code}),
    counselorCollegeAliases:d=>[d.toLowerCase()],canonicalCollegeName:d=>d,
    queueApprovalEmail,queueRejectionEmail,REJECTION_REASON,reconcileStudentWalkInsV19:async(_c,id)=>{reconciled.push(id);},Date});
  const invoke=async(action,id=target.id)=>{const args=handlers.get(`/api/accounts/:id/${action}`);assert.equal(args[0],requireSession);assert.equal(args[1],requireAdmin);let response,error;await args.at(-1)({params:{id},body:{reason:'test rejection'},user:{id:'admin'}},{json:x=>response=x},e=>error=e);return {response,error};};
  return {db,calls,invoke,reconciled};
}
for(const role of ['teaching','non_teaching'])test(`verified ${role} approval updates account and profile with canonical ID`,async()=>{
  const a=account(role,{role});const h=harness(a,{id:'wrong-legacy-id',email:a.email,role});const {response,error}=await h.invoke('approve');assert.equal(error,undefined);assert.equal(response.ok,true);assert.equal(response.notificationStatus,"queued");assert.equal(h.db.docs.get(`${APPROVAL_OUTBOX}/${a.id}`).email,a.email);assert.equal(h.db.accounts.get(a.id).approval_status,'Approved');assert.equal(h.db.docs.get(`profiles/${a.id}`).id,a.id);assert.ok(h.calls.includes('SELECT * FROM accounts WHERE id=? FOR UPDATE'));
});
test('verified student approval preserves counselor assignment and initializes assessment lock',async()=>{
  const a=account('student',{role:'student'});const counselor=account('counselor',{role:'counselor',approval_status:'Approved'});const department='College of Computing Sciences';
  const h=harness(a,{role:'student',email:a.email,department},{accounts:[[counselor.id,counselor]],docs:[['counselorDirectory/counselor',{active:true,department,name:'Counselor'}]],assignments:[{counselor_id:'counselor'}]});
  assert.equal((await h.invoke('approve')).response.ok,true);assert.equal(h.db.docs.get(`${APPROVAL_OUTBOX}/student`).email,a.email);assert.equal(h.db.docs.get('profiles/student').assignedCounselorId,'counselor');assert.equal(h.db.docs.get('assessmentLocks/student').status,'Eligible');assert.deepEqual(h.reconciled,['student']);
});
test('verified counselor approval activates directory and account',async()=>{
  const a=account('counselor',{role:'counselor'});const h=harness(a,{role:a.role,email:a.email,name:'Counselor',department:'College of Computing Sciences'});assert.equal((await h.invoke('approve')).response.ok,true);assert.equal(h.db.docs.get('counselorDirectory/counselor').active,true);assert.equal(h.db.docs.get(`${APPROVAL_OUTBOX}/counselor`).email,a.email);
});
test('unverified, missing account, profile mismatch and unavailable counselor cannot be approved',async()=>{
  const a=account('a',{email_verified_at:null});const h=harness(a,{role:a.role,email:a.email});assert.equal((await h.invoke('approve')).error.code,'account/email-unverified');assert.equal((await h.invoke('approve','missing')).error.code,'account/not-found');
  const b=account('b');assert.equal((await harness(b,{role:b.role,email:'different@psu.edu.ph'}).invoke('approve')).error.code,'account/profile-mismatch');
  const c=account('student',{role:'student'});assert.equal((await harness(c,{role:c.role,email:c.email,department:'College of Computing Sciences'}).invoke('approve')).error.code,'student/counselor-unavailable');
});
test('reject is soft deletion, preserves data and sessions are revoked; rejected cannot be approved',async()=>{
  const a=account('a');const h=harness(a,{role:a.role,email:a.email,name:'Retained'});const response=(await h.invoke('reject')).response;assert.equal(response.status,'Rejected');assert.equal(response.notificationStatus,'queued');assert.equal(h.db.docs.get('accountRejectionEmailOutbox/a').email,a.email);assert.equal(h.db.accounts.get(a.id).disabled,1);assert.equal(h.db.docs.get('profiles/a').name,'Retained');assert.equal(h.db.docs.get('profiles/a').rejectionReason,'test rejection');assert.equal(h.db.sessions.has(a.id),false);assert.equal((await h.invoke('approve')).error.code,'account/not-pending');
});
test('rejection rolls back if older schema cannot store Rejected; approved accounts protected',async()=>{
  const a=account('a');const h=harness(a,{role:a.role,email:a.email},{badSchema:true});assert.equal((await h.invoke('reject')).error.code,'account/rejection-schema');assert.equal(h.db.docs.get('profiles/a').approvalStatus,undefined);assert.equal(h.db.accounts.get('a').approval_status,'Pending approval');assert.equal(h.db.sessions.has('a'),true);
  const b=account('b',{approval_status:'Approved'});assert.equal((await harness(b,{role:b.role,email:b.email}).invoke('reject')).error.code,'account/not-pending');
});
test('UI uses authenticated list and both lists hide rejected records immediately; no audit toggle',()=>{
  const app=read('src/App.jsx'), service=read('src/services/profileService.js'), hook=read('src/hooks/useRows.js'), server=read('server/app.js');
  assert.match(service,/api\('\/accounts\/active'\)/);assert.match(server,/app\.get\('\/api\/accounts\/active',requireSession,requireAdmin/);assert.doesNotMatch(app,/listAccountApprovalStatuses|Show rejected registrations/);assert.match(app,/locallyRejectedProfiles\.includes/);assert.match(app,/locallyRejectedAccounts\.includes/);assert.match(hook,/request === generation/);assert.match(hook,/window\.addEventListener\("focus", refresh\)/);
});
