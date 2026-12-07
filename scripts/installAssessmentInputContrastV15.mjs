#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const mode = process.argv[2];
if (!['--check', '--install'].includes(mode)) {
  console.error('Usage: node scripts/installAssessmentInputContrastV15.mjs --check | --install');
  process.exit(2);
}

const root = process.cwd();
const main = path.join(root, 'src', 'main.jsx');
const profile = path.join(root, 'src', 'components', 'UserProfileFullScreen.jsx');
const css = path.join(root, 'src', 'mindtrack-assessment-input-contrast-v15.css');
const importLine = 'import "./mindtrack-assessment-input-contrast-v15.css";';

const fail = (msg) => {
  console.error('INCOMPATIBLE: ' + msg + '\nNo project files modified.');
  process.exit(1);
};

for (const file of [main, profile, css]) {
  if (!fs.existsSync(file)) fail('Expected file missing: ' + path.relative(root, file));
}

const mainSource = fs.readFileSync(main, 'utf8');
const profileSource = fs.readFileSync(profile, 'utf8');
if (!profileSource.includes('Assessment History') || !profileSource.includes('assessment-history-score-list') || !profileSource.includes('Selected Assessment Details')) {
  fail('UserProfileFullScreen assessment modal markup differs from expected.');
}

const already = mainSource.includes('mindtrack-assessment-input-contrast-v15.css');
const anchor = /^(?:\s*)ReactDOM\.createRoot\s*\(/gm;
const matches = [...mainSource.matchAll(anchor)];
if (!already && matches.length !== 1) fail('Could not identify the ReactDOM.createRoot anchor in src/main.jsx.');

const updated = already
  ? mainSource
  : mainSource.slice(0, matches[0].index) + importLine + '\n' + mainSource.slice(matches[0].index);

if (mode === '--check') {
  console.log(already ? 'Compatible. Already installed.' : 'Compatible. Ready to install: 1 import in src/main.jsx plus the extracted stylesheet.');
  process.exit(0);
}

if (already) {
  console.log('Already installed. No changes made.');
  process.exit(0);
}

const backup = main + '.before-assessment-input-v15.bak';
if (fs.existsSync(backup)) fail('Backup already exists: ' + path.relative(root, backup));
fs.copyFileSync(main, backup, fs.constants.COPYFILE_EXCL);
const tmp = main + '.v15.tmp';
try {
  fs.writeFileSync(tmp, updated, 'utf8');
  fs.renameSync(tmp, main);
} catch (err) {
  try { fs.rmSync(tmp, { force: true }); } catch {}
  fail('Failed to write src/main.jsx: ' + err.message);
}
console.log('Installed. Added CSS import to src/main.jsx. Backup created: ' + path.relative(root, backup));
