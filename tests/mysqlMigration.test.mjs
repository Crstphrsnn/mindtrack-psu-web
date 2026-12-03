import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const read = path => readFileSync(new URL(path,import.meta.url),'utf8');
const pkg=JSON.parse(read('../package.json'));
test('MindTrack has a real MySQL API rather than browser Firebase SDK',()=>{
  assert.ok(pkg.dependencies.mysql2 && pkg.dependencies.express && pkg.dependencies.bcryptjs);
  assert.equal(pkg.dependencies.firebase,undefined);
  assert.equal(existsSync(new URL('../src/services/firebase.js',import.meta.url)),false);
  assert.match(read('../server/schema.sql'),/CREATE TABLE IF NOT EXISTS accounts/);
  assert.match(read('../server/schema.sql'),/CREATE TABLE IF NOT EXISTS documents/);
  assert.match(read('../server/schema.sql'),/UNIQUE/);
});
test('MySQL auth gates counselor pending accounts and has no public super_admin registration',()=>{
  const server=read('../server/app.js');
  const frontend=read('../src/context/AuthContext.jsx');
  assert.match(server,/selfRoles = new Set\(\['student','teaching','non_teaching','counselor'\]/);
  assert.match(server,/account-pending-approval/);
  assert.match(frontend,/VALID_ROLES = \['student','teaching','non_teaching','counselor'\]/);
  assert.match(server,/counselor_assignments/);
});
test('Accounts page has counselor approval controls',()=>{
  const app=read('../src/App.jsx');
  assert.match(app,/function Accounts\(\) \{/);
  assert.match(app,/Approve Account/);
  assert.match(app,/accountApprovalStatus/);
});
