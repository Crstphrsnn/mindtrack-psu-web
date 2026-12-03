import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permitted } from '../server/security.js';
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
const counselor = id => ({id, role:'counselor', approval_status:'Approved', disabled:0, email_verified_at:'2026-01-01'});
const before = {ownerId:'student',requestedById:'ccs',targetCounselorId:'cbpa',status:'Pending approval',reason:'Original transfer reason'};
const cancel = (reason, id='cbpa') => ({...before,status:'Cancelled',cancelledById:id,cancellationReason:reason});
const access = (user,action,old=before,after=null) => permitted({user,collection:'transferRequests',id:'transfer1',action,before:old,after,lookup:async()=>null});
test('decline requires valid reason at server boundary, including whitespace and length checks',async()=>{
 for(const reason of [undefined,null,{},'', '  ', 'ab', 'x'.repeat(1001)]) assert.equal(await access(counselor('cbpa'),'update',before,cancel(reason)),false);
 for(const reason of ['Cannot accept this transfer.','x'.repeat(1000)]) assert.equal(await access(counselor('cbpa'),'update',before,cancel(reason)),true);
});
test('decline preserves original reason, participants, status protection and role restrictions',async()=>{
 assert.equal(await access(counselor('other'),'update',before,cancel('Reason','other')),false);
 assert.equal(await access(counselor('cbpa'),'update',before,{...cancel('Reason'),reason:'overwrite'}),false);
 assert.equal(await access(counselor('cbpa'),'update',before,{...cancel('Reason'),targetCounselorId:'other'}),false);
 assert.equal(await access(counselor('cbpa'),'update',{...before,status:'Approved'},cancel('Reason')),false);
 assert.equal(await access(counselor('cbpa'),'update',before,{...cancel('Reason'),cancelledById:'ccs'}),false);
});
test('only transfer participants and authorized admin may read the recorded reason',async()=>{
 const row=cancel('A recorded decline reason.');
 assert.equal(await access(counselor('ccs'),'read',row),true);
 assert.equal(await access(counselor('cbpa'),'read',row),true);
 assert.equal(await access(counselor('other'),'read',row),false);
 assert.equal(await access({...counselor('student'),role:'student'},'read',row),false);
 assert.equal(await access({...counselor('admin'),role:'super_admin'},'read',row),true);
});
test('decline modal validates before persisting, guards repeated submission, and retains input on error',()=>{
 const page=read('src/pages/counselor/CounselorTransfers.jsx');
 assert.match(page,/declineTarget && <CounselorNativeDialog/);
 assert.match(page,/required minLength=\{3\} maxLength=\{1000\}/);
 assert.doesNotMatch(page,/window\.prompt/);
 const submit=page.split('async function submitDecline')[1].split('if (!isCounselor) return null')[0];
 assert.match(submit,/declineSubmitting\.current \|\| processingTransferId/);
 assert.match(submit,/const reason = declineReason\.trim\(\)/);
 assert.match(submit,/await cancelOneTimeCounselorTransfer\(transfer.id, reason\);[\s\S]*setActiveTab\("history"\)/);
 assert.doesNotMatch(submit.split('catch (error)')[1],/setDeclineReason\(""\)/);
});
test('history distinguishes recipient decline from cancellation and preserves both reasons',()=>{
 const page=read('src/pages/counselor/CounselorTransfers.jsx');
 assert.match(page,/const declined = .*transfer\.cancelledById === transfer\.targetCounselorId/);
 assert.match(page,/transferStatusLabel\(transfer.status, declined\)/);
 assert.match(page,/if \(declined\) return "Declined"/);
 assert.match(page,/\{transfer\.reason && <p>Reason: \{transfer\.reason\}<\/p>\}[\s\S]*?Reason for declining[\s\S]*?transfer\.cancellationReason/);
 assert.match(page,/No decline reason was recorded\./);
});
test('exact assessment wording appears before tests and reminder only after successful submission',()=>{
 const app=read('src/App.jsx');
 const disclaimer=app.match(/<section\s+className="assessment-simple-guide assessment-page-shell mt31-assessment-disclaimer"[\s\S]*?<\/section>/)[0].replace(/\s+/g,' ');
 assert.ok(disclaimer.includes('This assessment is for self-assessment and informational purposes only and does not constitute medical advice, diagnosis, or treatment. It is not intended for self-diagnosis.'));
 const saved=app.split('if (saved) {')[1].split('if (\n    assessmentEligibilityLoading')[0];
 assert.match(saved,/Your results are for self-assessment and informational purposes only\. This tool does not provide a diagnosis or replace professional advice\. If you have any concerns, please consult a qualified healthcare professional\./);
 assert.match(saved,/What happens next\?/); assert.match(saved,/saved\.safetyFlag/); assert.match(saved,/Open Monitoring/);
 assert.ok(app.indexOf('mt31-assessment-disclaimer-title')<app.indexOf('aria-label="Assessment progress"'));
});
