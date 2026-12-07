import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REFERRAL_NATURE_OPTIONS, normalizeReferralNature, validateReferralReason } from '../src/utils/referralFields.mjs';
import { GENDER_IDENTITY_OPTIONS, validateGenderIdentity } from '../src/utils/genderOptions.mjs';
import { idleTimeoutMinutes, IDLE_WARNING_MS } from '../src/utils/idlePolicy.mjs';
import { newNotificationEmailJob, dueEmailJob, nextEmailRetry, emailReminderContent } from '../server/notificationEmailPlan.mjs';
import { planStatusNotifications } from '../server/statusNotificationPlan.js';
const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Nature of Problem has the seven requested choices for all referrers', () => {
  assert.deepEqual(REFERRAL_NATURE_OPTIONS, ['Family','Academics','Financial','Mental','Teachers','Relationship','Others']);
  assert.deepEqual(normalizeReferralNature('Financial'), { category: 'Financial', other: '', display: 'Financial' });
});
test('Others is conditional, trimmed, and requires specified text', () => {
  assert.deepEqual(normalizeReferralNature('Others', '  Housing concern  '), {
    category:'Others', other:'Housing concern', display:'Others: Housing concern',
  });
  assert.throws(() => normalizeReferralNature('Others',''), /Specify/);
  assert.throws(() => normalizeReferralNature('Invalid','text'), /valid Nature/);
});
test('Reason for Referral validates independently from category', () => {
  assert.equal(validateReferralReason('  Needs a guidance check-in.  '),'Needs a guidance check-in.');
  assert.throws(() => validateReferralReason('a'), /Reason for Referral/);
});
test('UI has dropdown, conditional Others, separate reason and prefilled printed name', () => {
  const app=file('../src/App.jsx');
  assert.match(app, /REFERRAL_NATURE_OPTIONS\.map/);
  assert.match(app, /form\.natureOfProblemCategory === "Others"/);
  assert.match(app, /Reason for Referral/);
  assert.match(app, /readOnly value=\{user\.name \|\| ""\}/);
  const service=file('../src/services/referralService.js');
  assert.match(service, /reasonForReferral: reason/);
  assert.match(service, /signatureName: String\(profile\.name/);
});
test('Server validates referral categories and reason independent of client', () => {
  const server=file('../server/app.js');
  assert.match(server,/normalizeReferralNature\(after\.natureOfProblemCategory/);
  assert.match(server,/validateReferralReason\(after\.reason\)/);
});
test('Registration can withhold gender identity', () => {
  assert.deepEqual(validateGenderIdentity('', ''), { gender:'', detail:'' });
  assert.deepEqual(validateGenderIdentity('Prefer not to say'), { gender:'Prefer not to say', detail:'' });
  assert.ok(GENDER_IDENTITY_OPTIONS.includes('Non-binary'));
});
test('Gender self-description is validated and not required for other choices', () => {
  assert.deepEqual(validateGenderIdentity('Self-describe', '  Genderfluid  '), {gender:'Self-describe', detail:'Genderfluid'});
  assert.throws(() => validateGenderIdentity('Self-describe',''), /describe your gender/);
  assert.throws(() => validateGenderIdentity('fake',''), /valid gender/);
  assert.equal(validateGenderIdentity('Male','unrelated').detail,'');
});
test('Registration validates gender at client and server and keeps details in privateProfiles', () => {
  assert.match(file('../src/pages/auth/Register.jsx'),/Gender identity \(optional\)/);
  assert.match(file('../src/context/AuthContext.jsx'),/validateGenderIdentity\(details.gender/);
  const server=file('../server/app.js');
  assert.match(server,/validateGenderIdentity\(p\.gender/);
  assert.match(server,/genderSelfDescription:genderIdentity.detail/);
});
test('Idle policy defaults to 15 minutes and warns one minute before', () => {
  assert.equal(idleTimeoutMinutes(),15);
  assert.equal(idleTimeoutMinutes('20'),20);
  assert.equal(idleTimeoutMinutes('0'),15);
  assert.equal(idleTimeoutMinutes('500'),15);
  assert.equal(IDLE_WARNING_MS,60_000);
});
test('Idle server enforcement uses expiring session, not API background polling', () => {
  const server=file('../server/app.js');
  assert.match(server,/new Date\(Date\.now\(\) \+ idleMs\)/);
  assert.match(server,/\/api\/auth\/activity/);
  assert.match(server,/SET expires_at=\? WHERE token_hash=\? AND expires_at>NOW\(3\)/);
  const ui=file('../src/components/IdleSessionGuard.jsx');
  assert.match(ui, /event\.isTrusted/);
  assert.match(ui, /session=idle/);
});
test('Outbox is durably queued as server-generated notifications', () => {
  const status=file('../server/statusNotifications.js');
  const incoming=file('../server/incomingCounselorNotifications.js');
  assert.match(status,/queueNotificationEmail\(conn, notificationId, event.ownerId\)/);
  assert.match(incoming,/queueNotificationEmail\(conn, notificationId, recipient\)/);
  assert.match(file('../server/notificationEmailOutbox.mjs'),/await transaction\(async conn/);
  assert.doesNotMatch(file('../server/security.js'), /['"]notificationEmailOutbox['"]/);
});
test('Outbox retries, leases and fails safely', () => {
  const now=100_000;
  const job=newNotificationEmailJob('n1','u2',now);
  assert.equal(dueEmailJob(job,now),true);
  assert.equal(dueEmailJob({...job,nextAttemptAt:now+10},now),false);
  assert.equal(dueEmailJob({...job,state:'sending',leaseUntil:now+20},now),false);
  assert.equal(dueEmailJob({...job,state:'sending',leaseUntil:now-10},now),true);
  assert.equal(dueEmailJob({...job,attempts:8},now),true); // retry later after provider recovers
  assert.equal(nextEmailRetry(1,now),now+60_000);
});
test('Email content excludes clinical and referral contents', () => {
  const message=emailReminderContent('https://mindtrack.example');
  assert.equal(message.subject,'New MindTrack notification');
  assert.match(message.text,/https:\/\/mindtrack\.example\/notifications/);
  for(const secret of ['Family','Assessment score','Counselor notes','Reason for Referral','severity']) {
    assert.doesNotMatch(message.text,new RegExp(secret,'i'));
  }
});

test('Teaching/non-teaching referrer is notified when assigned counselor changes referral status', () => {
  const key = 'referrals/ref-1';
  const before = new Map([[key, {data: {ownerId:'staff-1', status:'Received'}}]]);
  const after = new Map([[key, {ownerId:'staff-1', status:'Contacted', reason:'private concern'}]]);
  const notifications = planStatusNotifications({id:'counselor-1',role:'counselor'}, before, after, [key]);
  assert.equal(notifications.length,1);
  assert.equal(notifications[0].ownerId,'staff-1');
  assert.equal(notifications[0].targetPath,'/referrals');
  assert.doesNotMatch(JSON.stringify(notifications), /private concern/);
});
