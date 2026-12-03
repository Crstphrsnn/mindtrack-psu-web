#!/usr/bin/env node
// Safe, idempotent installer for the Counselor Transfers contrast-only stylesheet.
// Does not modify App.jsx, theme.css, database schema, roles, or transfer logic.
import fs from 'node:fs';
import path from 'node:path';

const mode = process.argv[2];
if (!['--check', '--install'].includes(mode)) {
  console.error('Usage: node scripts/installTransferContrastV16.mjs --check | --install');
  process.exit(2);
}
const root = process.cwd();
const jsxPath = path.join(root, 'src/pages/counselor/CounselorTransfers.jsx');
const cssPath = path.join(root, 'src/pages/counselor/CounselorTransfers.contrast-v16.css');
const oldCssPath = path.join(root, 'src/pages/counselor/CounselorTransfers.css');
const importLine = 'import "./CounselorTransfers.contrast-v16.css";';
const anchor = 'import "./CounselorTransfers.css";';
const fail = message => {
  console.error('INCOMPATIBLE: ' + message + '\nNo project files modified.');
  process.exit(1);
};
for (const file of [jsxPath, cssPath, oldCssPath]) {
  if (!fs.existsSync(file)) fail('Missing file: ' + path.relative(root, file) + '. Check ZIP extraction location.');
}
const source = fs.readFileSync(jsxPath, 'utf8');
const count = source.split(anchor).length - 1;
const installed = source.includes(importLine);
if (!installed && count !== 1) fail('Expected exactly one original Transfers CSS import. Current file differs; do not force overwrite.');
if (!source.includes('className="mt-transfers"') || !source.includes('mt-transfer-form-card') || !source.includes('mt-transfer-tabs')) {
  fail('CounselorTransfers.jsx markup differs from expected.');
}
if (mode === '--check') {
  console.log(installed ? 'Compatible. v16 CSS import already installed.' : 'Compatible. Ready to add one CSS import to CounselorTransfers.jsx.');
  process.exit(0);
}
if (installed) {
  console.log('Already installed. No file changes.');
  process.exit(0);
}
const backup = jsxPath + '.before-transfer-contrast-v16.bak';
if (fs.existsSync(backup)) fail('Backup already exists: ' + path.relative(root, backup));
const patched = source.replace(anchor, anchor + '\n' + importLine);
const temp = jsxPath + '.transfer-v16.tmp';
try {
  fs.copyFileSync(jsxPath, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(temp, patched, 'utf8');
  fs.renameSync(temp, jsxPath);
} catch (e) {
  if (fs.existsSync(temp)) fs.rmSync(temp, {force:true});
  fail('Could not save patch safely: ' + e.message);
}
console.log('INSTALLED: v16 CSS import added to CounselorTransfers.jsx');
console.log('Backup: ' + path.relative(root, backup));
