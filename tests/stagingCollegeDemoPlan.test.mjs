import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSixCollegeDemoPlan } from '../scripts/stagingCollegeDemoPlan.mjs';

test('6 colleges, each has 4 unique demo roles and emails', () => {
  const rows = makeSixCollegeDemoPlan();
  assert.equal(rows.length, 6);
  assert.equal(new Set(rows.map(r=>r.department)).size, 6);
  for (const group of rows) {
    assert.deepEqual(group.accounts.map(r=>r.role), ['counselor','teaching','non_teaching','student']);
    assert.equal(group.accounts.find(r=>r.role==='student').program, group.program);
  }
  assert.equal(new Set(rows.flatMap(r=>r.accounts.map(a=>a.email))).size,24);
});

test('reuses original four CCS demo emails without changing them', () => {
  const group = makeSixCollegeDemoPlan().find(r=>r.code==='ccs');
  assert.deepEqual(group.accounts.map(a=>a.email), [
    'counselor@mindtrack.test','teaching@mindtrack.test',
    'nonteaching@mindtrack.test','student@mindtrack.test',
  ]);
});

test('test emails are not PSU mailboxes', () => {
  assert.ok(makeSixCollegeDemoPlan().flatMap(r=>r.accounts).every(a=>a.email.endsWith('@mindtrack.test')));
});
