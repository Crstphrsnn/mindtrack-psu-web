import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const main = fs.readFileSync(path.join(root, 'src', 'main.jsx'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'mindtrack-assessment-contrast-v14.css'), 'utf8');
const profile = fs.readFileSync(path.join(root, 'src', 'components', 'UserProfileFullScreen.jsx'), 'utf8');

test('assessment review modal markup exists', () => {
  assert.match(profile, /Assessment History/);
  assert.match(profile, /Selected Assessment Details/);
  assert.match(profile, /assessment-history-score-list/);
});

test('dark mode overrides restore score chip readability', () => {
  assert.match(css, /assessment-history-score-list > span/);
  assert.match(css, /background:\s*var\(--mt-v14-chip\)/);
  assert.match(css, /-webkit-text-fill-color:\s*var\(--mt-v14-ink\)/);
});

test('dark mode overrides restore detail card readability', () => {
  assert.match(css, /review-request-detail-item/);
  assert.match(css, /review-request-details-text/);
  assert.match(css, /profile-assessment-difficulty-row strong/);
});

test('stylesheet import is present once', () => {
  assert.equal(main.split('mindtrack-assessment-contrast-v14.css').length - 1, 1);
});
