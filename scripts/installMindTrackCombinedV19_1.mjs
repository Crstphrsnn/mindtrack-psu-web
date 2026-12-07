/**
 * MindTrack v19.1: safe, idempotent installer.
 * In v19, each operation was re-searched *after* the preceding replacement,
 * so several anchors vanished because of the installer's own edits. In v19.1,
 * all anchors are found against the same untouched snapshot, then applied from
 * the end of each file toward the beginning.
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync, rmSync, mkdtempSync, copyFileSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const patchRoot = join(projectRoot, 'assets', 'patches');
const operationsFile = join(patchRoot, 'mindtrackCombinedV19_1Operations.json');
const newRoot = join(patchRoot, 'mindtrackCombinedV19New');
const args = new Set(process.argv.slice(2));
if (args.size !== 1 || !(args.has('--check') || args.has('--install'))) {
  console.error('Usage: node scripts/installMindTrackCombinedV19_1.mjs --check | --install');
  process.exit(2);
}
const installing = args.has('--install');
const fail = message => { console.error(message); process.exit(1); };
if (!existsSync(operationsFile)) fail('Missing v19.1 operations asset. Extract the complete ZIP into the project root.');
const operations = JSON.parse(readFileSync(operationsFile, 'utf8'));
const destinations = [
  'server/walkInAutoLinkV19.mjs',
  'src/components/StudentWalkInRecordsV19.jsx',
  'tests/mindTrackCombinedV19.test.mjs',
  'src/hooks/useReportsAnalyticsV18.js',
  'server/reportAnalyticsV18.mjs'
];
const optionalDestinations = new Set(['src/hooks/useReportsAnalyticsV18.js','server/reportAnalyticsV18.mjs']);
const safePath = rel => {
  const dest = resolve(projectRoot, rel);
  const tail = relative(projectRoot, dest);
  if (!tail || tail.startsWith('..') || isAbsolute(tail)) throw new Error(`Unsafe patch path: ${rel}`);
  return dest;
};
const failures = [];
for (const item of destinations) {
  if (!existsSync(join(newRoot, item))) failures.push(`Missing patch asset: ${item}`);
}
if (failures.length) fail(failures.join('\n'));

const content = path => existsSync(safePath(path)) ? readFileSync(safePath(path), 'utf8') : null;
const fullyInstalled = [
  ['server/app.js', 'MINDTRACK_COMBINED_V19_AUTO_WALKIN_LINK'],
  ['src/App.jsx', 'closingAssessmentIdV19Ref'],
  ['src/App.jsx', 'showRejectedAccountsV19'],
  ['src/App.jsx', 'StudentWalkInRecordsV19'],
  ['src/pages/counselor/IndividualInventory.jsx', 'closingEntryV19Ref'],
  ['server/adminAssessmentView.js', 'Legacy embedded session arrays']
].every(([file, marker]) => content(file)?.includes(marker)) &&
  destinations.filter(item=>!optionalDestinations.has(item)).every(item => existsSync(safePath(item)));
if (fullyInstalled) {
  const missingOptional = [...optionalDestinations].filter(item => !existsSync(safePath(item)));
  if (installing) {
    for (const item of missingOptional) {
      const target = safePath(item); mkdirSync(dirname(target), { recursive:true });
      copyFileSync(join(newRoot, item), target);
    }
  }
  console.log(`ALREADY INSTALLED: combined workflows v19.1; no existing source file overwritten.${missingOptional.length ? (installing ? ' Missing v18 modules repaired.' : ' Optional v18 modules will be restored on --install.') : ''}`);
  process.exit(0);
}
const exactTextRegex = value => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\n/g, '\\r?\\n'), 'g');
const singleMatch = (source, value) => {
  const matches = [...source.matchAll(exactTextRegex(value))];
  return matches.length === 1 ? matches[0] : null;
};
const originals = new Map();
const planned = new Map();
const groups = new Map();
for (const [index, op] of operations.entries()) {
  // Legacy v19 operation that removes a temporary JSX comment inserted by
  // earlier operations. It is checked and applied *after* all ordinary edits.
  if (op.path === 'src/App.jsx' && op.new === '' && op.old.includes('Prior generic lock message retained')) continue;
  if (!groups.has(op.path)) groups.set(op.path, []);
  groups.get(op.path).push({ ...op, index });
}
for (const [file, changes] of groups) {
  const source = content(file);
  if (source == null) { failures.push(`Missing required source file: ${file}`); continue; }
  originals.set(file, source);
  const patches = [];
  for (const op of changes) {
    const matched = singleMatch(source, op.old);
    if (!matched) {
      failures.push(`${file}: incompatible or duplicate anchor for operation #${op.index}; source preserved`);
      continue;
    }
    // Keep the CRLF/LF convention that the *matched block* already used.
    // Source files have a mixture of line endings; do not rewrite the whole file.
    const originalSegment = matched[0];
    const dominantCRLF = originalSegment.includes('\r\n') ||
      ((source.match(/\r\n/g)||[]).length > (source.match(/(?<!\r)\n/g)||[]).length);
    const eol = dominantCRLF ? '\r\n' : '\n';
    patches.push({start:matched.index, end:matched.index+originalSegment.length,
      replacement:op.new.replace(/\r?\n/g,eol), index:op.index});
  }
  patches.sort((a,b) => a.start - b.start);
  for (let i=1;i<patches.length;i++) {
    if (patches[i].start < patches[i-1].end) failures.push(`${file}: overlapping operations #${patches[i-1].index} and #${patches[i].index}`);
  }
  let output = source;
  if (patches.length === changes.length) {
    for (const p of patches.reverse()) output = output.slice(0,p.start) + p.replacement + output.slice(p.end);
    if (file === 'src/App.jsx') {
      const cleanup = operations.find(op => op.path===file && op.new==='' && op.old.includes('Prior generic lock message retained'));
      const removed = cleanup ? singleMatch(output, cleanup.old) : null;
      if (!removed) {
        failures.push(`${file}: cannot safely remove temporary migration-comment marker`);
      } else output = output.slice(0,removed.index) + output.slice(removed.index+removed[0].length);
    }
    planned.set(file, output);
  }
}
for (const item of destinations) {
  const existing = content(item);
  if (existing !== null && !optionalDestinations.has(item) && existing !== readFileSync(join(newRoot,item),'utf8'))
    failures.push(`${item}: destination has a different version; no overwrite allowed`);
}
if (failures.length) {
  console.error(`INCOMPATIBLE (${failures.length} issues). NO SOURCE FILES MODIFIED.`);
  for (const message of failures) console.error(' -',message);
  process.exit(1);
}
if (!installing) {
  console.log(`COMPATIBLE: ${operations.length} safe transformations validated against original file snapshots (${planned.size} existing files).`);
  console.log('No source files modified. Run --install to apply PATCH v19.1.');
  process.exit(0);
}

// Stage all modified bytes before touching any tracked source. On a failed
// multi-file installation, restore prior bytes and remove newly created assets.
const staging = mkdtempSync(join(tmpdir(), 'mindtrack-v19-1-'));
const touched = [], created = [];
try {
  let serial = 0;
  const work = [];
  for (const [file, after] of planned) if (after !== originals.get(file)) {
    const staged = join(staging, `modified-${serial++}`);
    writeFileSync(staged,after,'utf8'); work.push({file,staged,old:originals.get(file)});
  }
  const assets = destinations.filter(item => content(item) === null).map(item => ({file:item,from:join(newRoot,item)}));
  for (const {file,staged,old} of work) {
    const dest = safePath(file); const tmp = `${dest}.mindtrack-v19-1-${process.pid}.tmp`;
    copyFileSync(staged,tmp); renameSync(tmp,dest); touched.push({dest,old});
  }
  for (const {file,from} of assets) {
    const dest = safePath(file);mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(from,dest); created.push(dest);
  }
  console.log(`INSTALLED: combined MindTrack v19.1 (${work.length} updated files, ${assets.length} newly copied assets).`);
  console.log('Next: node --test .\\tests\\mindTrackCombinedV19.test.mjs; npm test; npm run build');
} catch (error) {
  for (const {dest,old} of touched.reverse()) {
    try { writeFileSync(dest,old,'utf8'); } catch (restoreError) { console.error('RESTORE FAILED:',dest,restoreError.message); }
  }
  for (const file of created.reverse()) {
    try {unlinkSync(file)} catch (removeError) {console.error('CLEANUP FAILED:', file,removeError.message)}
  }
  console.error('INSTALLATION ABORTED. Attempted to restore source files:',error.message);
  process.exitCode=1;
} finally {
  rmSync(staging,{recursive:true,force:true});
}
