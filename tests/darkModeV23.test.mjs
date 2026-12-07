import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('src/mindtrack-darkmode-visibility-v22.css');
const screen = css.split('/* Preserve the entire previous V22 cascade in print only. */')[0];
test('V23 shared contrast layer is loaded through the existing V22 import', () => {
  const main = read('src/main.jsx');
  assert.ok(main.indexOf('mindtrack-student-counselor-fixes.css') < main.indexOf('mindtrack-darkmode-visibility-v22.css'));
  assert.match(screen, /@layer mindtrack-dark-contrast-v23\s*\{\s*@media screen\s*\{/);
  assert.match(screen, /:root\[data-theme="dark"\]/);
});
test('V23 applies paired foreground/background to shared controls and semantic states', () => {
  for (const token of ['--mt23-raised', '--mt23-ink', '--mt23-danger-ink', '--mt23-warning-ink', '--mt23-success-ink', '.superadmin-referral-table .text-button', '.priority.extremely-severe', '.assessment-count-badge', '.account-approval-badge.pending', 'button:disabled', ':focus-visible', '::placeholder', '.pwa-status-action', '.mindtrack-password-toggle']) assert.ok(screen.includes(token), token);
});
test('hard-coded inline light panels and schedule badges have explicit dark hooks', () => {
  const app = read('src/App.jsx');
  for (const hook of ['mt23-followup-dialog', 'mt23-followup-readonly', 'mt23-followup-status', 'mt23-assigned-counselor-note', 'mt23-schedule-status', 'mt23-schedule-warning', 'mt23-schedule-success', 'mt23-schedule-icon']) {
    assert.ok(app.includes(`className="${hook}"`), hook);
    assert.ok(screen.includes(`.${hook}`), hook);
  }
  assert.ok(read('src/components/IdleSessionGuard.jsx').includes('className="mt23-idle-dialog"'));
  assert.ok(read('src/components/Layout.jsx').includes('className="mt23-notification-count"'));
});
test('V23 cache version changes while API responses remain excluded', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /shell-v11-v25-rejection-notice/);
  assert.match(sw, /runtime-v11-v25-rejection-notice/);
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(css, /Preserve the entire previous V22 cascade in print only/);
});
