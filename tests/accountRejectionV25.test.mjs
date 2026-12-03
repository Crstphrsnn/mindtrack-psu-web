import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REJECTION_OUTBOX,queueRejectionEmail,releaseRejectedRegistration,processRejectionEmail,rejectionEmailContent} from '../server/accountRejectionV25.mjs';
const read=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const a={id:'old-id',email:'example@psu.edu.ph',role:'student',approval_status:'Rejected',disabled:1};
function harness(account=a) {
 let db={account:account?{...account}:null,docs:new Map(),sessions:true,tokens:true};
 let now=1000;const sent=[];const errors=[];
 const conn={execute:async(sql,args)=>{
  if(sql.startsWith('SELECT * FROM accounts WHERE email='))return [[db.account?.email===args[0]?db.account:null].filter(Boolean)];
  if(sql.startsWith('DELETE FROM sessions'))db.sessions=false;
  else if(sql.startsWith('DELETE FROM auth_tokens'))db.tokens=false;
  else if(sql.startsWith('UPDATE accounts SET email='))db.account.email=args[0];
  else throw Error(sql);
  return [{affectedRows:1}];
 }};
 const row=async(_,c,id)=>db.docs.has(c+'/'+id)?{id,data:structuredClone(db.docs.get(c+'/'+id))}:null;
 const saveDoc=async(_,c,id,data,prev)=>{const key=c+'/'+id;if(!prev&&db.docs.has(key))throw Error('duplicate');db.docs.set(key,structuredClone(data));};
 const transaction=async fn=>{const snapshot=structuredClone(db);try{return await fn(conn);}catch(e){db=snapshot;throw e;}};
 const deps={transaction,row,saveDoc,deliver:async m=>{sent.push(m);},readAccount:async()=>db.account,baseUrl:()=> 'https://mindtrack.example',clock:()=>now,logFailure:e=>errors.push(e)};
 return {get db(){return db;},conn,row,saveDoc,transaction,deps,sent,errors,advance:n=>{now+=n;},queue:()=>transaction(c=>queueRejectionEmail(c,a,saveDoc,now)),process:()=>processRejectionEmail(a.id,deps),job:()=>db.docs.get(REJECTION_OUTBOX+'/'+a.id)};
}
test('rejection notice contains automatic wording, registration URL and no private case data',()=>{const m=rejectionEmailContent('https://mindtrack.example');assert.match(m.subject,/Rejected/);assert.match(m.text,/Super Admin/);assert.match(m.text,/https:\/\/mindtrack.example\/register/);assert.match(m.text,/verify your email/);assert.match(m.text,/already submitted/);});
test('rejection job delivers to disabled account exactly once under ordinary execution',async()=>{const h=harness();assert.equal(await h.queue(),'queued');assert.equal(await h.process(),'sent');assert.equal(await h.process(),'not-due');assert.equal(h.sent.length,1);assert.equal(h.sent[0].to,a.email);assert.equal(h.job().state,'sent');assert.equal(h.job().email,undefined);});
test('provider failure retains job and automatically retries after delay',async()=>{const h=harness();await h.queue();const good=h.deps.deliver;h.deps.deliver=async()=>{throw Error('provider failure');};assert.equal(await h.process(),'pending');assert.equal(h.job().attempts,1);assert.equal(h.job().email,a.email);assert.equal(h.errors.length,1);assert.equal(await h.process(),'not-due');h.advance(60_001);h.deps.deliver=good;assert.equal(await h.process(),'sent');assert.equal(h.sent.length,1);});
test('stale sending lease is recovered, and active lease is respected',async()=>{const h=harness();await h.queue();h.job().state='sending';h.job().leaseUntil=2000;assert.equal(await h.process(),'not-due');h.advance(1001);assert.equal(await h.process(),'sent');});
test('worker cancels rather than sends when the rejected account no longer exists or is active',async()=>{for(const acc of [null,{...a,approval_status:'Approved',disabled:0}]){const h=harness(acc);await h.queue();assert.equal(await h.process(),'cancelled');assert.equal(h.sent.length,0);}});
test('noninstitutional and header-injection recipients cannot be queued',async()=>{const h=harness();for(const email of ['test@example.com','x\r\nBcc:bad@psu.edu.ph'])assert.equal(await queueRejectionEmail(h.conn,{...a,email},h.saveDoc),'not-eligible');assert.equal(h.db.docs.size,0);});
test('new registration can release rejected email while retaining old account ID and data',async()=>{const h=harness();h.db.docs.set('profiles/old-id',{name:'Old profile',rejectedBy:'admin'});await h.queue();assert.equal(await h.transaction(c=>releaseRejectedRegistration(c,a.email,h)) ,true);assert.equal(h.db.account.id,a.id);assert.equal(h.db.account.email,'old-id@rejected.invalid');assert.equal(h.db.account.disabled,1);assert.equal(h.db.docs.get('profiles/old-id').name,'Old profile');assert.equal(h.db.docs.get('rejectedRegistrationArchive/old-id').originalEmail,a.email);assert.equal(h.db.tokens,false);assert.equal(h.db.sessions,false);assert.equal(await h.process(),'sent');assert.equal(h.sent[0].to,a.email);});
test('pending, approved, protected or non-disabled accounts cannot release their emails',async()=>{for(const account of [{...a,approval_status:'Pending approval'},{...a,approval_status:'Approved'},{...a,role:'super_admin'},{...a,disabled:0}]){const h=harness(account);await assert.rejects(h.transaction(c=>releaseRejectedRegistration(c,a.email,h)),{code:'auth/email-already-in-use'});assert.equal(h.db.account.email,a.email);assert.equal(h.db.docs.size,0);}});
test('email release and archive roll back if the new registration fails',async()=>{const h=harness();await assert.rejects(h.transaction(async c=>{await releaseRejectedRegistration(c,a.email,h);throw Error('insert failed');}));assert.equal(h.db.account.email,a.email);assert.equal(h.db.docs.size,0);assert.equal(h.db.tokens,true);});
test('new email needs no release, registration still generates a new ID and verification token',async()=>{const h=harness(null);assert.equal(await releaseRejectedRegistration(h.conn,a.email,h),false);const s=read('server/app.js');assert.match(s,/const id = randomUUID\(\), pwdHash/);assert.match(s,/await releaseRejectedRegistration\(conn,email,\{row,saveDoc\}\);\s*await conn.execute\('INSERT INTO accounts/);assert.match(s,/return issueActionToken\(conn,id,'verify'\)/);});
test('both admin actions have confirmation but no manual rejection message prompt',()=>{const ui=read('src/App.jsx');assert.equal((ui.match(/const result = await rejectMindTrackAccount\(account.id\)/g)||[]).length,2);assert.doesNotMatch(ui,/window.prompt\(`Optional reason for rejecting/);assert.equal((ui.match(/Automatic rejection email queued for delivery/g)||[]).length,2);assert.match(read('src/pages/auth/Login.jsx'),/register again using your PSU institutional email/);});
test('rejection jobs and audit archive are private and worker starts automatically',()=>{assert.doesNotMatch(read('server/security.js'),/accountRejectionEmailOutbox|rejectedRegistrationArchive/);assert.match(read('server/start.js'),/startAccountRejectionEmailWorker\(\)/);assert.match(read('server/accountRejectionWorkerV25.mjs'),/setInterval\(\(\)=>void flush\(\),30_000\)/);assert.match(read('server/app.js'),/return queueRejectionEmail\(conn,account,saveDoc\)/);});
