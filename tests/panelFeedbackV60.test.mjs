import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const urgency = read('src/config/counselingUrgency.js');
const counseling = read('src/services/counselingService.js');
const assessment = read('src/services/assessmentService.js');
const assessmentCase = read('src/services/assessmentCaseService.js');
const app = read('src/App.jsx');
const layout = read('src/components/Layout.jsx');
const server = read('server/app.js');
const security = read('server/security.js');

test('current urgent counseling categories and historical urgency are preserved', async () => {
  const {COUNSELING_CONCERNS, counselingUrgencyForConcern} = await import('../src/config/counselingUrgency.js');
  const values = COUNSELING_CONCERNS.map(x => x.value);
  for (const concern of ['Self harm thoughts/behavior','Sexual assault','Physical Abuse','Sexual Harassment','Threats','Bullying','Cyberbullying']) {
    assert.ok(values.includes(concern));
    assert.equal(counselingUrgencyForConcern(concern), 'Urgent');
  }
  for (const concern of ['Suicidal thoughts','Rape or Sexual Assault','Sexual Abuse','Family Violence','Severe Bullying or Cyberbullying','Stalking or Persistent Harassment']) {
    assert.ok(!values.includes(concern));
    assert.equal(counselingUrgencyForConcern(concern), 'Urgent');
  }
  assert.match(urgency, /#dc2626/);
  assert.match(urgency, /#16a34a/);
});

test('preferred counselor and academic role conflict are implemented', () => {
  assert.match(counseling, /preferredCounselorId/);
  assert.match(counseling, /roleConflictChecked/);
  assert.match(app, /Preferred counselor/);
  assert.match(app, /Counselor role-conflict check/);
  assert.match(app, /teacher\/instructor/);
  assert.match(security, /validPreferredCounselor/);
});

test('pending requests do not reserve time slots; counselor booking remains exclusive', () => {
  assert.match(counseling, /Pending requests[\s\S]*do not reserve slots|Pending preferences no longer reserve slots|preference only/);
  assert.match(counseling, /state:\s*"booked"/);
  assert.match(counseling, /ensureBookedSlotAvailable/);
  assert.doesNotMatch(counseling, /state:\s*"held"/);
});

test('counseling requests remain non-declinable', () => {
  assert.doesNotMatch(counseling, /Declined Request|Decline counseling request|status:\s*"Declined"/i);
  assert.doesNotMatch(app, />\s*Decline\s*</i);
});

test('one-month assessment cooldown is shared by client and server', () => {
  for (const source of [assessment, assessmentCase, security, server, app]) assert.match(source, /assessmentCooldown\.mjs/);
  assert.match(app, /one-month cooldown/);
  assert.match(app, /Next eligible assessment/);
});

test('student assessment module is labelled Results Monitoring and shows date and tools', () => {
  assert.match(layout, /\["\/results",\s*"Results Monitoring"/);
  assert.equal((app.match(/title="Psychological Assessment Results Monitoring"/g) || []).length, 3);
  assert.match(app, /Your Results Monitoring page/);
  assert.match(app, /path="\/results"/);
  assert.match(app, /path="\/monitoring"[\s\S]*Navigate to="\/results"/);
  assert.match(app, /Date Taken/);
  assert.match(app, /Assessment Tools Used/);
  assert.match(app, /WHO5_TITLE/);
  assert.match(app, /PHQ9_TITLE/);
  assert.match(app, /GAD7_TITLE/);
  assert.match(app, /DASS21_TITLE/);
});

test('reports are presented as filtering rather than analytics', () => {
  assert.match(app, /Reports and Filtering/);
  assert.match(app, /Filter scope/);
  assert.match(app, /Assessment Case Summary/);
  assert.match(app, /Counseling Summary/);
  assert.match(app, /Referral Summary/);
  assert.match(app, /Counselor Transfer Summary/);
  assert.doesNotMatch(app, /Reports and Analytics/);
});

test('urgent email is privacy-safe and contains no student identity fields', () => {
  const emailFn = read('server/notificationEmailPlan.mjs');
  assert.match(emailFn, /You have an urgent counseling request/);
  assert.match(emailFn, /You have an urgent referral request/);
  assert.doesNotMatch(emailFn, /ownerName|studentName|after\.category|after\.date|after\.time/);
});

test('counselor request queue sorts by urgency and exposes a color legend', () => {
  assert.match(app, /Counseling Urgency/);
  assert.match(app, /COUNSELING_URGENCY_LEGEND/);
  assert.match(app, /urgencyRank/);
  assert.match(app, /counseling-urgency-badge/);
});

test('V60 preserves critical V59 safeguards while adding panel feedback', () => {
  assert.match(assessmentCase, /runTransaction/);
  assert.match(assessmentCase, /Counseling is recommended/);
  assert.match(counseling, /recommendedActions/);
  assert.match(app, /normalizeReferralNature/);
  assert.match(app, /validateReferralReason/);
  assert.match(server, /reconcileStudentWalkInsV19/);
  assert.match(security, /Super Admin: assessments are strictly read-only/);
});

test('academic role conflict requires an explicit answer and server-owned urgency', () => {
  assert.match(counseling, /hasRoleConflictAnswer/);
  assert.match(counseling, /validRoleConflictAnswer/);
  assert.match(security, /rowData\.roleConflictChecked !== academic/);
  assert.match(security, /rowData\.roleConflictDeclared !== false/);
  assert.match(security, /rowData\.urgencyLevel !== counselingUrgency/);
});

test('counseling email uses configured provider and omits sensitive request details', () => {
  const emailFn = read('server/notificationEmailOutbox.mjs');
  assert.match(emailFn, /sendConfiguredEmail/);
  assert.doesNotMatch(emailFn, /SMTP_HOST|SMTP_USER|SMTP_PASSWORD|nodemailer/);
  assert.doesNotMatch(emailFn, /ownerName|studentName|after\.category|after\.date|after\.time/);
});
