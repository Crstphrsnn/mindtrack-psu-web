import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modifyApp, modifyLayout, modifyMain, modifyServiceWorker } from '../scripts/installCounselorModalContrastV101.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const backup = path.join(root, 'src/App.jsx.before-counselor-v101.bak');
const original = fs.existsSync(backup) ? fs.readFileSync(backup, 'utf8') : read('src/App.jsx');

test('tolerates single-line close button JSX handler', () => {
  const source = original.replace(/onClick\s*=\s*\{\s*closeRequestReview\s*\}/, 'onClick={closeRequestReview}');
  const result = modifyApp(source);
  assert.match(result, /closingRequestInProgressRef\.current = true/);
  assert.match(result, /event\.stopPropagation\(\); closeRequestReview\(\)/);
});
test('tolerates no-argument close callback and whitespace changes', () => {
  const source = original.replace(/onClick\s*=\s*\{\s*closeRequestReview\s*\}/, 'onClick={ () => closeRequestReview() }');
  assert.match(modifyApp(source), /event\.stopPropagation\(\); closeRequestReview\(\)/);
});
test('rejects an unrelated X handler even when installer marker already exists', () => {
  const actual = /onClick=\{\(event\) => \{ event\.preventDefault\(\); event\.stopPropagation\(\); closeRequestReview\(\); \}\}/;
  assert.match(original,actual);
  const source=original.replace(actual,'onClick={handleSomethingElse}');
  assert.throws(()=>modifyApp(source),/X button: unknown onClick/);
});
test('keeps draft-warning and URL restoration protection', () => {
  const output = modifyApp(original);
  assert.match(output, /unsaved counseling changes/);
  assert.match(output, /closingRequestInProgressRef\.current \|\| rowsAreLoading/);
  assert.match(output, /screenRouteWithParams\(location, \{ request: null \}\)/);
  assert.equal(modifyApp(output), output);
});
test('preserves role-scoped counselor styling and gradient icons', () => {
  const out = modifyLayout(read('src/components/Layout.jsx'));
  assert.match(out, /mt10-counselor-blue-gradient/);
  assert.match(out, /data-mindtrack-role/);
  const css = read('src/mindtrack-counselor-contrast-close-v10.css');
  assert.match(css, /--mt10-pale-ink/);
});
test('repeated import/cache update remains idempotent', () => {
  for (const [file, transform] of [
    ['src/main.jsx', modifyMain], ['public/sw.js', modifyServiceWorker], ['src/components/Layout.jsx', modifyLayout]
  ]) {
    const once = transform(read(file));
    assert.equal(transform(once), once);
  }
});
