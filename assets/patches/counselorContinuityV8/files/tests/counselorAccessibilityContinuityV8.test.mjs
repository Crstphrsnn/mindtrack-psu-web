import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const layout = read('../src/components/Layout.jsx');
const app = read('../src/App.jsx');
const main = read('../src/main.jsx');
const css = read('../src/counselor-accessibility-v8.css');
const sw = read('../public/sw.js');

// Tests check the regression contract and expected code wiring. Full browser
// interaction still requires a real-device staging acceptance test.
test('counselor shell scopes usability rules without replacing other roles', () => {
  assert.match(layout, /user\?\.role === "counselor" \? " role-counselor" : ""/);
  assert.match(layout, /menu\[user\.role\]/);
  for(const role of ['student','teaching','non_teaching','counselor','super_admin'])
    assert.match(layout, new RegExp(`${role}: \\[`, 'm'));
});
test('counselor stylesheet loads after existing mobile and dark theme rules', () => {
  assert.ok(main.indexOf('"./counselor-accessibility-v8.css"') > main.indexOf('"./mobile-accessibility.css"'));
  assert.match(css, /\.app-shell\.role-counselor/);
});
test('counseling cards, action controls, schedule and referrals are covered', () => {
  for (const cls of ['counseling-request-user-card', 'counseling-request-list-actions', 'review-request-modal-actions', 'mindtrack-schedule-stats', 'inventory-actions', 'referral-review-actions'])
    assert.ok(css.includes(cls), `Missing counselor UI area: ${cls}`);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /:focus-visible/);
});
test('disabled controls remain disabled; no unsafe pointer-events override', () => {
  assert.match(css, /button:not\(:disabled\)/);
  assert.match(css, /button:disabled, \[aria-disabled="true"\]/);
  assert.doesNotMatch(css, /:disabled[^\{]*\{[^}]*pointer-events:\s*auto/s);
  assert.match(app, /counselingRequestLimitBlocked/);
  assert.match(app, /requestIsReadOnly\(selected\)/);
});
test('student can reach existing request without bypassing one-active-request rule', () => {
  assert.match(app, /New counseling request temporarily unavailable/);
  assert.match(app, /className="secondary-button counseling-view-existing-request"[\s\S]*?onClick=\{\(\) => setCounselingView\("updates"\)\}/);
  assert.match(app, /one active counseling request at a time/);
});
test('follow-up dialog has readable paired dark surface and text, not just light text on white', () => {
  assert.match(app, /className="mt-counselor-followup-modal"/);
  assert.match(css, /:root\[data-theme="dark"\] \.mt-counselor-followup-modal/);
  assert.match(css, /background:\s*#172b45 !important/);
  assert.match(css, /color:\s*#eff7ff !important/);
});
test('PWA cache is refreshed without caching private clinical API responses', () => {
  assert.match(sw, /mindtrack-mysql-pwa-shell-v8-counselor/);
  assert.match(sw, /mindtrack-mysql-pwa-runtime-v8-counselor/);
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(sw, /request\.mode === "navigate"/);
});
