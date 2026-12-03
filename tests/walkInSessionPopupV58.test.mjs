import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const page=read('src/pages/counselor/IndividualInventory.jsx');
const css=read('src/pages/counselor/IndividualInventory.css');
const popup=page.split('{activeSession && <CounselorNativeDialog')[1];
test('V58 session cards launch a sibling native modal without expanding the case list',()=>{
  assert.match(page,/aria-haspopup="dialog"/);
  assert.match(page,/setSessionSelection\(\{entryId:selected\.id,key:item\.key\}\)/);
  assert.doesNotMatch(page,/aria-expanded|Hide session details|expandedSession/);
  assert.match(page,/<\/CounselorNativeDialog>\}\s*\{activeSession && <CounselorNativeDialog/);
  assert.match(popup,/aria-labelledby="mt58-session-title" onDismiss=\{closeSession\}/);
});
test('V58 selection resolves against current authorized case and resets when case changes',()=>{
  assert.match(page,/!isAdmin && selected && sessionSelection\?\.entryId===selected\.id/);
  assert.match(page,/walkInSessions\(selected\)\.find\(item=>item\.key===sessionSelection\.key\)/);
  assert.match(page,/useEffect\(\(\)=>\{setSessionSelection\(null\);\},\[selected\?\.id\]\)/);
  assert.match(page,/if \(entries\.error \|\| !current\) \{setSelected\(null\);setSessionSelection\(null\)/);
});
test('V58 popup preserves role-gated session-specific details and never edits historical documentation',()=>{
  for(const title of ['Request Details','Counselor Review','Private Counseling Notes']) assert.ok(popup.includes(title));
  assert.match(popup,/activeSession\.documentation\.counselorRemarks/);
  assert.match(popup,/activeSession\.documentation\[key\]/);
  assert.match(popup,/activeSession\.readOnly/);
  assert.match(popup,/Historical remarks were not separately saved/);
  assert.doesNotMatch(popup,/<textarea|<input|<select|beginEdit\(|updateIndividualInventory\(/);
});
test('V58 modal has persistent X and back controls, native dismissal, focus return and mobile layout',()=>{
  assert.match(popup,/aria-label="Close session details" onClick=\{closeSession\}/);
  assert.match(popup,/onClick=\{closeSession\}>Back to Session History/);
  const native=read('src/components/CounselorNativeDialog.jsx');
  assert.match(native,/dialog\.showModal\(\)/);
  assert.match(native,/previous\.focus\(\{ preventScroll: true \}\)/);
  assert.match(native,/onCancel=/);
  assert.match(css,/\.mt58-session-body \{[^}]*overflow-y:auto/);
  assert.match(css,/\.mt58-session-header \{[^}]*flex:0 0 auto/);
  assert.match(css,/\.mt58-session-footer \{[^}]*flex:0 0 auto/);
  assert.match(css,/@media\(max-width:650px\)[\s\S]*\.mt58-session-body \.inventory-detail-grid \{ grid-template-columns:minmax\(0,1fr\)/);
  assert.match(read('public/sw.js'),/v58-session-popup/);
});
