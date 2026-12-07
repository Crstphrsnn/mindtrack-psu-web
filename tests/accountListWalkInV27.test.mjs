import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const app=read('src/App.jsx'), inventory=read('src/pages/counselor/IndividualInventory.jsx'), css=read('src/mindtrack-darkmode-visibility-v22.css'), baseCss=read('src/styles.css');
test('shared user profiles and admin accounts use the reference list, preserving account controls and metadata',()=>{
  const profiles=app.slice(app.indexOf('<h2>User List</h2>'),app.indexOf('{selected && (',app.indexOf('<h2>User List</h2>')));
  const accounts=app.slice(app.indexOf('<h2>Account List</h2>'),app.indexOf('// FEEDBACK ANALYTICS - SUPER ADMIN'));
  assert.match(profiles,/<ul className="mt27-account-list" aria-label="User profiles">/);
  assert.match(profiles,/transferred=\{isTransferredAccount\(account\)\}/);
  assert.match(profiles,/Not provided/);
  assert.match(accounts,/<ul className="mt27-account-list" aria-label="Accounts">/);
  assert.match(accounts,/showEmail/);
  assert.match(accounts,/generalUserRole\(String\(account.role/);
  for(const page of [profiles,accounts]) {
    assert.match(page,/<AccountListIdentityV27/);
    assert.match(page,/<AccountViewIconV27/);
    assert.match(page,/accountApprovalStatus\(account\) === "Pending approval"/);
    assert.match(page,/disabled=\{Boolean\(approvingAccountId \|\| rejectingAccountId\) \|\| account.emailVerified !== true\}/);
    assert.match(page,/onClick=\{\(\)=> void approveAccount\(account\)\}|onClick=\{\(\) => void approveAccount\(account\)\}/);
    assert.match(page,/onClick=\{\(\) => void rejectAccount\(account\)\}/);
    assert.match(page,/aria-label="Approve Account"/);
    assert.match(page,/aria-label="Reject Account"/);
  }
  assert.doesNotMatch(profiles,/<table>|<div className="table-wrap">/);
  assert.match(profiles,/showApproval=\{isSuperAdmin\}/);
  assert.match(profiles,/\{isSuperAdmin && accountApprovalStatus\(account\) === "Pending approval" &&/);
  assert.match(profiles,/visibleUsers\.map\(account =>/);
  assert.match(profiles,/key=\{account.id\}/);
  assert.match(profiles,/navigate\(screenRouteWithParams\(location, \{ profile: account.id \}\)/);
  const identity=app.slice(app.indexOf('function AccountListIdentityV27'),app.indexOf('function AccountViewIconV27'));
  assert.match(identity,/!showApproval && transferred && <span className="transferred-table-badge">Transferred<\/span>/);
  assert.match(identity,/showApproval && <div className="mt27-account-statuses"/);
  assert.match(css,/\.mt27-account-list > \.mt27-account-row/);
  assert.match(css,/\.mt27-account-action-pair/);
});
test('admin lists render noninteractive refresh labels and polling cleanup remains intact',()=>{
  assert.equal((app.match(/<AccountAutoRefreshLabelV27 \/>/g)||[]).length,2);
  const label=app.slice(app.indexOf("function AccountAutoRefreshLabelV27()"),app.indexOf("function AccountIntegrityNoticeV24"));
  assert.match(label, /<p className="mt27-account-refresh-label"/);
  assert.doesNotMatch(label, /<button|onClick|tabIndex/);
  const hook=read('src/hooks/useRows.js');
  assert.match(hook,/filters.autoRefresh \? window.setInterval/);
  assert.match(hook,/document.visibilityState === "visible"/);
  assert.match(hook,/window.clearInterval\(timer\)/);
});
test('walk-in edit suppresses stale details URL and successful save suppresses stale edit URL',()=>{
  assert.match(inventory,/if \(editingId \|\| editEntryId \|\| closingEntryV19Ref.current === id\) return/);
  assert.match(inventory,/const beginEdit = entry => \{[^\n]*closingEntryV19Ref.current=entry.id;[^\n]*setEditingId\(entry.id\);[^\n]*setSelected\(null\);[^\n]*setTab\('new'\)/);
  assert.match(inventory,/const closeEditor = \(\) => \{[^\n]*closingEditV19Ref.current=editingId\|\|editEntryId;[^\n]*setEditingId\(''\)/);
  assert.match(inventory,/setMessage\(editingId \? 'Walk-in counseling entry updated successfully\.'/);
  assert.match(inventory,/setForm\(\{\.\.\.emptyInventoryForm\(\),studentId:'',status:'',date:'',time:''\}\);closeEditor\(\);/);
});
test('walk-in saved modal is dismissible and only triggered after successful persistence',()=>{
  const save=inventory.slice(inventory.indexOf('const save = async'),inventory.indexOf('return <div className="individual-inventory"'));
  assert.ok(save.indexOf('await createIndividualInventory(form)')<save.indexOf('setMessage(editingId ?'));
  assert.match(save,/catch\(e\) \{setError/);
  assert.match(inventory,/\{message && <CounselorNativeDialog className="mt27-inventory-save/);
  assert.match(inventory,/onClick=\{\(\)=>setMessage\(''\)\}>OK<\/button>/);
  assert.match(inventory,/onDismiss=\{\(\)=>setMessage\(''\)\}/);
});
