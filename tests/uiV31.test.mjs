import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('V31 assessment replaces generic instructions with disclaimer, retaining confidentiality',()=>{
 const app=read('src/App.jsx');
 const section=app.match(/<section\s+className="assessment-simple-guide assessment-page-shell mt31-assessment-disclaimer"[\s\S]*?<\/section>/)?.[0];
 assert.ok(section); assert.match(section,/>Disclaimer</);
 assert.match(section,/does not\s+constitute medical advice, diagnosis, or treatment\. It is not intended for self-diagnosis\./);
 assert.doesNotMatch(app,/How to answer/); assert.match(app,/Confidentiality Assurance/);
});
test('V31 walk-in layout is counselor scoped and preserves role-gated private notes and edit action',()=>{
 const page=read('src/pages/counselor/IndividualInventory.jsx');
 assert.match(page,/\$\{isAdmin \? "" : " mt31-walkin-details"\}/);
 assert.match(page,/!isAdmin && <section className="mt-inventory-detail-section"><h3>Confidential counseling documentation/);
 assert.match(page,/!isAdmin && <button type="button" className="primary-button" onClick=\{\(\)=>beginEdit\(selected\)\}>\{isTerminatedWalkIn\(selected\)\?'Edit Student Details':'Edit Entry'\}/);
 assert.match(page,/mt-inventory-dialog-body/); assert.match(page,/mt-inventory-dialog-footer/);
 const css=read('src/mindtrack-darkmode-visibility-v22.css');
 assert.match(css,/\.mt31-walkin-details \.inventory-detail-grid \{ grid-template-columns:minmax\(0,1fr\)/);
});
test('V31 transfer success is a dismissible modal after successful submission, not a claim of approved transfer',()=>{
 const page=read('src/pages/counselor/CounselorTransfers.jsx');
 const submit=page.split('async function submitTransferRequest')[1].split('async function approveTransfer')[0];
 assert.match(submit,/await submitOneTimeCounselorTransfer[\s\S]*setTransferConfirmation\(true\);\s*\} catch/);
 assert.doesNotMatch(submit,/setNotice\(\{\s*type: "success"/);
 assert.match(page,/transferConfirmation && <TransferSuccessDialog onDismiss=\{\(\) => setTransferConfirmation\(false\)\}/);
 const dialog=read('src/components/TransferSuccessDialog.jsx');
 assert.match(dialog,/<CounselorNativeDialog[^>]+aria-modal="true"/);
 assert.match(dialog,/The student remains assigned to you until the receiving counselor approves it\./);
 assert.match(dialog,/onClick=\{onDismiss\}>OK/);
});
