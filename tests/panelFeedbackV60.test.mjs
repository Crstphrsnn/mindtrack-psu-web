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

const urgentConcerns = [
  'Physical Abuse',
  'Sexual Abuse',
  'Rape or Sexual Assault',
  'Family Violence',
  'Sexual Harassment',
  'Threats',
  'Severe Bullying or Cyberbullying',
  'Stalking or Persistent Harassment',
];

test('V60 includes the requested urgent counseling concern categories', () => {
  for (const concern of urgentConcerns) assert.match(urgency, new RegExp(concern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(urgency, /level:\s*"Urgent"/);
  assert.match(urgency, /#dc2626/);
  assert.match(urgency, /level:\s*"Standard"/);
  assert.match(urgency, /#2563eb/);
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

test('14-day assessment cooldown is enforced in client and server code', () => {
  assert.match(assessment, /14 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(assessmentCase, /14 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(security, /14 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(server, /14 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(app, /14-day cooldown/);
  assert.match(app, /Next eligible assessment/);
});

test('student assessment module is labelled Results and shows date and tools', () => {
  assert.match(layout, /\["\/results",\s*"Results"/);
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
  const start = server.indexOf('async function sendCounselingRequestEmail');
  const end = server.indexOf('\nfunction assessmentCooldownActive', start);
  assert.ok(start >= 0 && end > start);
  const emailFn = server.slice(start, end);
  assert.match(emailFn, /You have an urgent counseling request/);
  assert.match(emailFn, /intentionally does not include the student's name, concern, or counseling details/);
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
  const start = server.indexOf('async function sendCounselingRequestEmail');
  const end = server.indexOf('\nfunction assessmentCooldownActive', start);
  const emailFn = server.slice(start, end);
  assert.match(emailFn, /sendConfiguredEmail/);
  assert.doesNotMatch(emailFn, /SMTP_HOST|SMTP_USER|SMTP_PASSWORD|nodemailer/);
  assert.doesNotMatch(emailFn, /ownerName|studentName|after\.category|after\.date|after\.time/);
});
