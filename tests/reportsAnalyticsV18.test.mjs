import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { buildReportAnalyticsV18 } from '../server/reportAnalyticsV18.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = path => readFileSync(join(root,path), 'utf8');

test('analytics groups actual assessment cases by college, program, user type, sex and severity', () => {
  const report = buildReportAnalyticsV18({
    assessments: [
      { ownerId: 'a', priority: 'Mild', role:'student', department:'CCS', program:'BSIT' },
      { ownerId: 'b', priority: 'Moderate', role:'student', department:'CIT', program:'BSCpE' },
    ],
    profilesById: { a:{ gender:'Male' }, b:{gender:'Female'} },
  });
  assert.equal(report.assessmentTotal,2);
  for (const dimension of ['college','program','userType','sex']) assert.equal(report.assessmentBreakdown.filter(r=>r.dimension===dimension).reduce((s,r)=>s+r.count,0),2);
  assert.deepEqual(report.assessmentBreakdown.find(r=>r.dimension==='sex'&&r.label==='Female'),{dimension:'sex',label:'Female',priority:'Moderate',count:1});
});

test('counseling grouped by college/program/user type/sex; only scheduled statuses count as scheduled', () => {
  const report = buildReportAnalyticsV18({ consultations: [
    { ownerId:'a', role:'student', department:'CCS', program:'BSIT', status:'Pending approval', date:'2026-11-01', time:'10:00' },
    { ownerId:'a', role:'student', department:'CCS', program:'BSIT', status:'Rescheduled' },
    { ownerId:'b', role:'student', department:'CIT', program:'BSCpE', status:'Scheduled for counseling' },
  ], profilesById:{a:{gender:'Female'},b:{gender:'Male'}}});
  assert.equal(report.counselingTotal, 3);
  assert.equal(report.scheduledTotal, 2);
  for (const dimension of ['college','program','userType','sex']) assert.equal(report.counselingBreakdown.filter(r=>r.dimension===dimension).reduce((s,r)=>s+r.requests,0),3);
  assert.equal(report.counselingBreakdown.find(r=>r.dimension==='college'&&r.label==='CCS').scheduledSessions,1);
});

test('referrals populate status, urgency, month and all demographic categories, including missing fields', () => {
  const report = buildReportAnalyticsV18({ referrals: [
    {status:'Received',urgency:'Urgent',createdAt:'2026-11-25T17:30:00.000Z',yearLevel:'2nd Year',age:20,department:'CCS',program:'BSIT'},
    {status:'Received',department:'CIT'},
  ]});
  assert.equal(report.referralTotal,2);
  for (const dimension of ['status','urgency','month']) assert.equal(report.referralBreakdown.filter(r=>r.dimension===dimension).reduce((s,r)=>s+r.count,0),2);
  for (const dimension of ['yearLevel','college','program','ageGroup']) assert.equal(report.referralDemographics.filter(r=>r.dimension===dimension).reduce((s,r)=>s+r.count,0),2);
  assert.equal(report.referralBreakdown.find(r=>r.dimension==='month'&&r.label==='2026-11').count,1);
  assert.equal(report.referralDemographics.find(r=>r.dimension==='ageGroup'&&r.label==='18–20').count,1);
});

test('aggregate output contains only chart counts and labels, no confidential case or identifying text', () => {
  const report = buildReportAnalyticsV18({ assessments: [{ownerId:'user-xyz',priority:'Mild',department:'CCS',privateNotes:'DONOTEXPORT',answers:['SECRET']}],
    consultations:[{ownerId:'user-xyz',department:'CCS',status:'Pending approval',message:'PERSONAL_MESSAGE'}],
    referrals:[{status:'Received',department:'CCS',reason:'REASON_SECRET',slip:{address:'ADDRESS_SECRET'}}],
  });
  const json = JSON.stringify(report);
  for (const secret of ['DONOTEXPORT','SECRET','user-xyz','PERSONAL_MESSAGE','REASON_SECRET','ADDRESS_SECRET']) assert.ok(!json.includes(secret), `leaked ${secret}`);
});

test('server route is authenticated and respects server security policy and current counselor reassignment', () => {
  const app = source('server/app.js');
  const start = app.indexOf("app.get('/api/reports/analytics', requireSession");
  assert.ok(start >= 0, 'install the report route before running integrated checks');
  const endpoint = app.slice(start, app.indexOf('// END MINDTRACK_REPORTS_ANALYTICS_V18',start));
  assert.match(endpoint, /approved\(req\.user\)/);
  assert.match(endpoint, /authDocAccess\(/);
  assert.match(endpoint, /assignedCounselorId !== req\.user\.id/);
  assert.match(endpoint, /Cache-Control.*no-store/);
  assert.match(endpoint, /res\.json\(\{ report \}\)/);
});

test('Reports page imports aggregate-only hook; API reads server data only', () => {
  assert.match(source('src/App.jsx'), /import \{ useReportsAnalytics \} from "\.\/hooks\/useReportsAnalyticsV18"/);
  const hook = source('src/hooks/useReportsAnalyticsV18.js');
  assert.match(hook, /api\("\/reports\/analytics"/);
  assert.ok(!hook.includes('getDocs('));
  assert.match(hook,/mindtrack:mysql-changed/);
});
