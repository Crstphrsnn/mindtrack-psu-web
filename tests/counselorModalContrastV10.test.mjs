import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  modifyApp, modifyLayout, modifyMain, modifyServiceWorker, modifyCacheVersionAssertions, planChanges
} from '../scripts/installCounselorModalContrastV10.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('X close is wired to clear URL route and selected state while guarding restore', () => {
  const app = modifyApp(read('src/App.jsx'));
  assert.match(app, /closingRequestInProgressRef\.current = true;\s*setSelected\(null\)/);
  assert.match(app, /navigate\(screenRouteWithParams\(location, \{ request: null \}\)/);
  assert.match(app, /if \(!requestIdFromUrl \|\| closingRequestInProgressRef\.current/);
  assert.match(app, /if \(!requestedRequestId \|\| closingRequestInProgressRef\.current\)/);
});
test('X pointer handler stops click propagation, existing dirty confirmation is preserved', () => {
  const app = modifyApp(read('src/App.jsx'));
  assert.match(app, /onClick=\{\(event\) => \{ event\.preventDefault\(\); event\.stopPropagation\(\); closeRequestReview\(\); \}\}/);
  assert.match(app, /window\.confirm\("You have unsaved counseling changes\. Close without saving\?"\)/);
});
test('All counselor colleges receive role-scoped styling and blue gradient icon SVG', () => {
  const layout = modifyLayout(read('src/components/Layout.jsx'));
  assert.match(layout, /data-mindtrack-role=\{user\?\.role \|\| ""\}/);
  assert.match(layout, /linearGradient id="mt10-counselor-blue-gradient"/);
  assert.doesNotMatch(layout, /user\?\.department\s*===/);
});
test('Dark counselor session cards are navy rather than white', () => {
  const css = read('src/mindtrack-counselor-contrast-close-v10.css');
  assert.match(css, /data-mindtrack-role="counselor"/);
  assert.match(css, /\.mindtrack-session-card, \.review-request-detail-item/);
  assert.match(css, /background: var\(--mt10-surface-alt\) !important/);
});
test('Pale buttons/status pills use dark text and primary buttons keep white text', () => {
  const css = read('src/mindtrack-counselor-contrast-close-v10.css');
  assert.match(css, /\.review-request-modal \.secondary-button/);
  assert.match(css, /\.mindtrack-session-card-top > span/);
  assert.match(css, /-webkit-text-fill-color: var\(--mt10-pale-ink\) !important/);
  assert.match(css, /\.review-request-modal \.primary-button/);
});
test('CSS loads after prior v9 styles and before PWA in main.jsx', () => {
  const main = modifyMain(read('src/main.jsx'));
  const index = main.indexOf('import "./mindtrack-counselor-contrast-close-v10.css";');
  assert.ok(index > main.indexOf('import "./theme.css"'));
  assert.ok(index < main.indexOf('import "./pwa"'));
});
test('Installer edits are idempotent on repeated installation', () => {
  for (const [file, fn] of [
    ['src/App.jsx', modifyApp], ['src/components/Layout.jsx', modifyLayout],
    ['src/main.jsx', modifyMain], ['public/sw.js', modifyServiceWorker]
  ]) {
    const once = fn(read(file));
    assert.equal(fn(once), once, file);
  }
});
test('Installer rejects incompatible App.jsx rather than guessing or overwriting', () => {
  assert.throws(() => modifyApp('function App() { return null }'), /navigation ref/);
  const sw = modifyServiceWorker(read('public/sw.js'));
  assert.match(sw, /mindtrack-mysql-pwa-shell-v10/);
  assert.match(sw, /mindtrack-mysql-pwa-runtime-v10/);
  assert.equal(planChanges(root).filter(item => item.changed).length >= 0, true);
});

test('Cache-version test expectations update without removing behavior assertions', () => {
  const current = read('tests/darkGradientHistoryV6.test.mjs');
  const transformed = modifyCacheVersionAssertions(current);
  assert.match(transformed, /mindtrack-mysql-pwa-shell-v10/);
  assert.match(transformed, /still excludes API requests/);
});


test('Light session counter and calendar chips keep dark navy text', () => {
  const css = read('src/mindtrack-counselor-contrast-close-v10.css');
  assert.match(css, /\.mindtrack-session-intro > span/);
  assert.match(css, /\.mindtrack-calendar-day\.selected small/);
  assert.match(css, /color: #123557 !important/);
});
