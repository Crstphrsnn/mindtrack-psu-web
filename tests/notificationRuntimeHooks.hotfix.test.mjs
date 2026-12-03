import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../'+f, import.meta.url),'utf8');
test('status notifier has a defined clean helper',()=>{
 const text=read('server/statusNotifications.js');
 if(text.includes('senderName: clean(sender.name)')) assert.match(text,/\b(?:const|function)\s+clean\s*(?:=|\()/);
});
test('docs commit hook saves incoming notifications inside transaction',()=>{
 const text=read('server/app.js');const start=text.indexOf("app.post('/api/docs/commit'");const end=text.indexOf('const __dirname=',start);
 assert.ok(start>0&&end>start);
 const handler=text.slice(start,end);
 assert.match(handler,/await persistStatusNotifications\(conn,req\.user,beforeMap,afterMap,sorted\)/);
 assert.match(handler,/await persistIncomingCounselorNotifications\(conn,req\.user,beforeMap,afterMap,sorted\)/);
 const incoming=handler.indexOf('await persistIncomingCounselorNotifications(');
 const endTx=handler.indexOf('    });',incoming);
 assert.ok(endTx>incoming,'notification persisted before transaction closure');
});
test('notifications are delivered based on verified counselor assignment',()=>{
 const text=read('server/incomingCounselorNotifications.js');
 assert.match(text,/canonicalReferralCounselor\(conn, item\.department\)/);
 assert.match(text,/sender\.assignedCounselorId/);
 assert.match(text,/await saveDoc\(conn, 'notifications'/);
 assert.doesNotMatch(text,/assessmentAnswers|privateNotes|counselorRemarks/);
});
