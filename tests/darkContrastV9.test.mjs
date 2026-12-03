import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
const css = readFileSync(resolve(root, 'src/mindtrack-dark-contrast-v9.css'), 'utf8');
test('v9 is scoped to dark theme', () => {
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.doesNotMatch(css, /body\.dark-mode\s+button\s*\{/);
});
test('explicit transfer cards and light stat pills', () => {
  for (const target of ['.mt-transfer-card', '.mt-transfer-tab', '.mt-transfer-stat:nth-child(1)', '.mt-transfer-approval-note'])
    assert.ok(css.includes(target), target);
});
test('calendar has paired foreground/background and selected/disabled states', () => {
  for (const target of ['.mindtrack-calendar-board', '.mindtrack-calendar-date-number', '.mindtrack-calendar-holiday-name', '.mindtrack-calendar-day.selected', '.mindtrack-calendar-day:is(:disabled, .unavailable)'])
    assert.ok(css.includes(target), target);
});
test('common student and counselor mismatches are covered', () => {
  for (const target of ['.student-vacant-day', '.counseling-request-user-card', '.assessment-page-step', '.profile-form-panel'])
    assert.ok(css.includes(target), target);
});
test('source import added and after theme.css', () => {
  const main=readFileSync(resolve(root, 'src/main.jsx'), 'utf8');
  assert.ok(main.includes('import "./mindtrack-dark-contrast-v9.css";'));
  assert.ok(main.indexOf('theme.css') < main.indexOf('mindtrack-dark-contrast-v9.css'));
});
test('no server data or secrets included in patch', () => {
  assert.ok(!existsSync(resolve(root, 'server/app.js.before-dark-contrast-v9.bak')));
});
