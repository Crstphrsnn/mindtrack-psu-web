import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const read = file => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const app = read('src/App.jsx');
const css = read('src/mindtrack-assessment-perquestion-close-v17.css');
const main = read('src/main.jsx');

test('v17 is imported exactly once after existing CSS styles', () => {
  assert.equal(main.split('mindtrack-assessment-perquestion-close-v17.css').length - 1, 1);
  assert.ok(main.indexOf('mindtrack-assessment-perquestion-close-v17.css') > main.indexOf('./theme.css'));
});
test('dark-only per-question answer boxes use dark ink on pale backgrounds', () => {
  assert.match(css, /html\[data-theme="dark"\] \.assessment-history-review-modal \.assessment-answer-response \{/);
  assert.match(css, /background: #eaf3ff !important/);
  assert.match(css, /-webkit-text-fill-color: #123654 !important/);
  assert.match(css, /assessment-answer-instrument-heading/);
});
test('per-question answer display remains counselor-only', () => {
  assert.match(app, /function renderAssessmentAnswers\(/);
  assert.match(app, /user\.role !==\s*"counselor"/);
  assert.match(app, /className="assessment-answer-response"/);
});
test('assessment X click explicitly stops event propagation and invokes close', () => {
  assert.match(app, /event\.preventDefault\(\); event\.stopPropagation\(\); closeAssessmentReview\(\);/);
  assert.match(css, /pointer-events: auto !important/);
});
test('close suppresses URL-based automatic modal reopening', () => {
  assert.match(app, /closingAssessmentIdV19Ref\.current = caseIdFromUrl \|\| selected\?\.id \|\| "";/);
  assert.match(app, /if \(closingAssessmentIdV19Ref\.current === caseIdFromUrl \|\| casesLoading/);
  assert.match(app, /if \(!caseIdFromUrl\) \{\s*closingAssessmentIdV19Ref\.current = "";/);
});
