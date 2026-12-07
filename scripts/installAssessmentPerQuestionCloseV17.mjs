#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const mode = process.argv[2];
if (mode !== '--check' && mode !== '--install') {
  console.error('Usage: node scripts/installAssessmentPerQuestionCloseV17.mjs --check | --install');
  process.exit(2);
}
const root = process.cwd();
const appPath = path.join(root, 'src', 'App.jsx');
const mainPath = path.join(root, 'src', 'main.jsx');
const cssPath = path.join(root, 'src', 'mindtrack-assessment-perquestion-close-v17.css');
const fail = message => { console.error('INCOMPATIBLE: ' + message + '\nNo source files modified.'); process.exit(1); };
for (const file of [appPath, mainPath, cssPath]) {
  if (!fs.existsSync(file)) fail('Missing file: ' + path.relative(root, file));
}
const source = fs.readFileSync(appPath, 'utf8');
const main = fs.readFileSync(mainPath, 'utf8');
const importLine = 'import "./mindtrack-assessment-perquestion-close-v17.css";';
const marker = 'const assessmentCaseCloseSuppressionRef = useRef(null);';
const installed = source.includes(marker);
const imported = main.includes('mindtrack-assessment-perquestion-close-v17.css');
if (installed !== imported) fail('Partial v17 install detected; please inspect src/App.jsx and src/main.jsx.');
if (installed && imported) {
  console.log('Compatible. Already installed.');
  process.exit(0);
}
const once = (haystack, needle, description) => {
  const first = haystack.indexOf(needle);
  if (first < 0 || haystack.indexOf(needle, first + needle.length) >= 0) fail(description + ': expected one anchor; found zero or more than one.');
  return haystack.replace(needle, replacements.get(needle));
};
const replacements = new Map();
const refAnchor = '  const assessmentReturnRef = useRef(null);';
replacements.set(refAnchor, refAnchor + '\n  // Prevent closed deep-link modals from reopening during React state/router updates.\n  ' + marker);
const effectAnchor = '    if (!caseIdFromUrl || casesLoading || casesError || selected?.id === caseIdFromUrl) return;';
replacements.set(effectAnchor,
`    if (!caseIdFromUrl) {
      assessmentCaseCloseSuppressionRef.current = null;
      return;
    }
    // Closing updates React state before the router clears ?case=. Do not rehydrate that ID.
    if (assessmentCaseCloseSuppressionRef.current === caseIdFromUrl) return;
    // A genuinely different deep link is allowed to open normally.
    if (assessmentCaseCloseSuppressionRef.current !== null) assessmentCaseCloseSuppressionRef.current = null;
    if (casesLoading || casesError || selected?.id === caseIdFromUrl) return;`);
const closeAnchor = '  function closeAssessmentReview() {\n    const returnContext = assessmentReturnRef.current;';
replacements.set(closeAnchor, '  function closeAssessmentReview() {\n    assessmentCaseCloseSuppressionRef.current = caseIdFromUrl || selected?.id || null;\n    const returnContext = assessmentReturnRef.current;');
const order = [refAnchor, effectAnchor, closeAnchor];
let nextApp = source;
for (const needle of order) nextApp = once(nextApp, needle, needle.slice(0,65));
// Only the Counselor Assessment Case X control, not other dialogs or their permissions.
const xRegionStart = nextApp.indexOf('{selected && !isSuperAdmin && (');
const xRegionEnd = nextApp.indexOf('className="review-request-modal-body assessment-history-review-body"', xRegionStart);
if (xRegionStart < 0 || xRegionEnd < 0) fail('Counselor assessment modal region not found.');
let xRegion = nextApp.slice(xRegionStart, xRegionEnd);
const handler = /onClick=\{\s*closeAssessmentReview\s*\}/g;
const matches = [...xRegion.matchAll(handler)];
if (matches.length !== 1) fail('Counselor assessment X click handler: expected one match; found ' + matches.length);
xRegion = xRegion.replace(handler, 'onClick={event => { event.preventDefault(); event.stopPropagation(); closeAssessmentReview(); }}');
nextApp = nextApp.slice(0, xRegionStart) + xRegion + nextApp.slice(xRegionEnd);
// Add the stylesheet at the end of imports, after v13-v15 if available.
const createRoot = /^ReactDOM\.createRoot\s*\(/m;
const rootMatches = [...main.matchAll(/^ReactDOM\.createRoot\s*\(/gm)];
if (rootMatches.length !== 1) fail('src/main.jsx ReactDOM.createRoot anchor differs from expected.');
const nextMain = main.slice(0, rootMatches[0].index) + importLine + '\n\n' + main.slice(rootMatches[0].index);
if (mode === '--check') {
  console.log('Compatible. Ready to install v17: guarded assessment modal close + counselor X handler + dark-mode answer contrast CSS.');
  process.exit(0);
}
for (const file of [appPath, mainPath]) if (fs.existsSync(file + '.before-assessment-v17.bak')) fail('Backup already exists: ' + path.relative(root, file) + '.before-assessment-v17.bak');
// Backup both files before modifying either. Keep backups out of git.
fs.copyFileSync(appPath, appPath + '.before-assessment-v17.bak', fs.constants.COPYFILE_EXCL);
fs.copyFileSync(mainPath, mainPath + '.before-assessment-v17.bak', fs.constants.COPYFILE_EXCL);
try {
  fs.writeFileSync(appPath, nextApp, 'utf8');
  fs.writeFileSync(mainPath, nextMain, 'utf8');
} catch (err) {
  fs.copyFileSync(appPath + '.before-assessment-v17.bak', appPath);
  fs.copyFileSync(mainPath + '.before-assessment-v17.bak', mainPath);
  fail('Write failed and originals restored: ' + err.message);
}
console.log('Installed v17. Backups created for App.jsx and main.jsx.');
