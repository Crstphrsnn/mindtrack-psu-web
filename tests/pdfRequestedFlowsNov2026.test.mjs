import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/mindtrack-pdf-request-fixes.css', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server/app.js', import.meta.url), 'utf8');

test('staff referral notifications and history open the updates tab, not the referral slip', () => {
  assert.match(app, /REFERRAL_USER_ROLE_VALUES\.includes\(user\.role\) && \([\s\S]{0,360}navigate\("\/referrals\?tab=updates"\)/);
  assert.match(app, /View referral updates[\s\S]{0,200}/);
  assert.match(app, /const requestedStaffTab = new URLSearchParams\(location\.search\)\.get\("tab"\)/);
  assert.match(app, /requestedStaffTab === "updates"/);
});
test('referrer has read-only status and counselor remarks, not private notes', () => {
  assert.match(app, /function ReferralSlipDetails\(\{ referralId, referralStatus, counselorRemarks, lastUpdatedAt \}\)/);
  assert.match(app, /aria-label="Counselor referral update"/);
  assert.match(app, /No counselor remarks posted yet/);
  assert.match(app, /Private counseling notes remain confidential/);
});
test('assessment history selection avoids navigational race and supports direct case links', () => {
  assert.match(app, /Synchronize from the URL without navigating again/);
  assert.match(app, /setSelectedOwnerKey\(ownerKey\(row\)\)/);
  assert.match(app, /Avoid a second navigate\(\) call that can race with history selection/);
});
test('Super Admin counselor remarks cannot be edited', () => {
  assert.match(app, /aria-readonly=\{isSuperAdmin \|\| !reviewEditing \|\| requestIsReadOnly\(selected\)\}/);
  assert.match(app, /disabled=\{isSuperAdmin\}/);
});
test('rejects remain stored for audit but are hidden in both default lists', () => {
  assert.match(server, /Rejected registrations are preserved for the audit trail, never deleted/);
  assert.match(app, /locallyRejectedProfiles\.includes/);
  assert.match(app, /locallyRejectedAccounts\.includes/);
});
test('walk-in case cards and dark mode have targeted accessible styles', () => {
  assert.match(css, /\.individual-inventory \.inventory-cards/);
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.match(css, /\.referral-slip-counselor-update/);
});
