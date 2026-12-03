import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const css = fs.readFileSync(path.join(root,'src/pages/counselor/CounselorTransfers.contrast-v16.css'),'utf8');
const src = fs.readFileSync(path.join(root,'src/pages/counselor/CounselorTransfers.jsx'),'utf8');

test('stylesheet imported after original Transfers CSS, exactly once', () => {
  assert.equal(src.split('CounselorTransfers.contrast-v16.css').length - 1, 1);
  assert.ok(src.indexOf('import "./CounselorTransfers.css";') < src.indexOf('import "./CounselorTransfers.contrast-v16.css";'));
});
test('dark styles are scoped to counselor transfers, not global components', () => {
  assert.match(css, /:root\[data-theme="dark"\] \.app-shell \.content \.mt-transfers/);
  assert.doesNotMatch(css, /\bbody\s*\{/);
});
test('form titles, descriptions and fields are made readable on navy panels', () => {
  assert.match(css, /\.mt-transfer-section-head h2/);
  assert.match(css, /-webkit-text-fill-color:\s*#a5e1ff/);
  assert.match(css, /\.mt-transfer-field label/);
  assert.match(css, /\.mt-transfer-field :is\(select, textarea\)/);
});
test('pale summary and notice surfaces retain dark legible ink', () => {
  assert.match(css, /\.mt-transfer-stat:nth-child\(1\)/);
  assert.match(css, /--mt-transfer-stat-ink: #183c79/);
  assert.match(css, /\.mt-transfer-approval-note/);
  assert.match(css, /-webkit-text-fill-color: #143859/);
});
test('History tabs, action buttons and badges have explicit contrast', () => {
  assert.match(css, /\.mt-transfer-tab\[aria-selected="true"\]/);
  assert.match(css, /\.mt-transfer-tab > span/);
  assert.match(css, /\.mt-transfer-status-approved/);
  assert.match(css, /\.mt-transfer-submit:disabled/);
});
