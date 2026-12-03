import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const main = fs.readFileSync(path.join(root, 'src', 'main.jsx'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'mindtrack-assessment-input-contrast-v15.css'), 'utf8');
const profile = fs.readFileSync(path.join(root, 'src', 'components', 'UserProfileFullScreen.jsx'), 'utf8');

test('assessment history modal markup exists', () => {
  assert.match(profile, /Assessment History/);
  assert.match(profile, /Selected Assessment Details/);
  assert.match(profile, /assessment-history-score-list/);
});

test('dark mode fix targets hidden assessment history chip values', () => {
  assert.match(css, /assessment-history-item \.assessment-history-score-list > span/);
  assert.match(css, /-webkit-text-fill-color:\s*var\(--mt-v15-chip-ink\)/);
  assert.match(css, /background:\s*var\(--mt-v15-chip-bg\)/);
});

test('dark mode fix restores labels and detail text readability', () => {
  assert.match(css, /assessment-history-open-label/);
  assert.match(css, /review-request-detail-item strong/);
  assert.match(css, /assessment-history-item-top small/);
});

test('stylesheet import is present once', () => {
  assert.equal(main.split('mindtrack-assessment-input-contrast-v15.css').length - 1, 1);
});
