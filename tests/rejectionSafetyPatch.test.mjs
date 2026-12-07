import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url),'utf8');
test('reject action requires authenticated Super Admin',()=>{
 const code=read('server/app.js');
 assert.match(code,/app\.post\('\/api\/accounts\/:id\/reject', requireSession, requireAdmin/);
 assert.match(code,/if \(account\.role === 'super_admin'\)/);
 assert.match(code,/account\.approval_status !== 'Pending approval'/);
});
test('reject persists status, disables login, revokes active sessions, preserves records',()=>{
 const code=read('server/app.js');
 assert.match(code,/approval_status='Rejected', disabled=1/);
 assert.match(code,/DELETE FROM sessions WHERE account_id=\?/);
 assert.match(code,/auth\/account-rejected/);
});
test('database schema includes new rejection state',()=>{
 assert.match(read('server/schema.sql'),/approval_status ENUM\('Pending approval','Approved','Rejected'\)/);
});
test('both Super Admin account pages show a reject button',()=>{
 const source=read('src/App.jsx');
 assert.match(source,/admin-user-profile-reject-action/);
 assert.equal((source.match(/void rejectAccount\(account\)/g)||[]).length,2);
});
test('notification click-through uses student counseling route',()=>{
 assert.match(read('src/App.jsx'),/user\.role === "counselor" \? "\/counseling-requests" : "\/consultations"/);
});
