import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const patchRoot = join(projectRoot,'assets','patches');
const operations=JSON.parse(readFileSync(join(patchRoot,'mindtrackCombinedV19Operations.json'),'utf8'));
const newRoot=join(patchRoot,'mindtrackCombinedV19New');
// Rechecking after installation must not reject earlier anchors that were
// subsequently refined by another v19 replacement.
const installedSignatures=[
  ['server/app.js','MINDTRACK_COMBINED_V19_AUTO_WALKIN_LINK'],
  ['src/App.jsx','closingAssessmentIdV19Ref'],
  ['src/App.jsx','showRejectedAccountsV19'],
  ['src/App.jsx','StudentWalkInRecordsV19'],
  ['src/pages/counselor/IndividualInventory.jsx','closingEntryV19Ref'],
  ['server/adminAssessmentView.js','Legacy embedded session arrays'],
];
const fullyInstalled=installedSignatures.every(([file,marker])=>{
  const dest=join(projectRoot,file);
  return existsSync(dest)&&readFileSync(dest,'utf8').includes(marker);
}) && ['server/walkInAutoLinkV19.mjs','src/components/StudentWalkInRecordsV19.jsx','tests/mindTrackCombinedV19.test.mjs'].every(path=>existsSync(join(projectRoot,path)));
const args=new Set(process.argv.slice(2));
const checking=args.has('--check');
const installing=args.has('--install');
if (!checking && !installing) { console.error('Usage: node scripts/installMindTrackCombinedV19.mjs --check|--install'); process.exit(2); }
if (fullyInstalled) {
  if (installing) for (const rel of ['src/hooks/useReportsAnalyticsV18.js','server/reportAnalyticsV18.mjs']) {
    const dest=join(projectRoot,rel),source=join(newRoot,rel);
    if (!existsSync(dest) && existsSync(source)) {mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,readFileSync(source));}
  }
  console.log('ALREADY INSTALLED: MindTrack combined workflows v19; existing source preserved.');
  process.exit(0);
}
const changed=new Map(), failures=[];
const uniqueCount=(s,needle)=>s.split(needle).length-1;
for (const op of operations) {
  const dest=join(projectRoot,op.path);
  if (!existsSync(dest)) { failures.push(`${op.path}: expected source file is missing`);continue; }
  const current=changed.has(op.path)?changed.get(op.path):readFileSync(dest,'utf8');
  // Idempotence. If this precise replacement already exists, do not reapply.
  if (current.includes(op.new) && !current.includes(op.old)) { changed.set(op.path,current);continue; }
  if (uniqueCount(current,op.old)!==1) {
    failures.push(`${op.path}: incompatible source around ${JSON.stringify(op.old.slice(0,90))}`);
    continue;
  }
  changed.set(op.path,current.replace(op.old,op.new));
}
const newFiles=[
  {path:'server/walkInAutoLinkV19.mjs'},
  {path:'src/components/StudentWalkInRecordsV19.jsx'},
  {path:'tests/mindTrackCombinedV19.test.mjs'},
  // Optional repair for the missing v18 modules reported by Railway.
  {path:'src/hooks/useReportsAnalyticsV18.js',optional:true},
  {path:'server/reportAnalyticsV18.mjs',optional:true},
];
for (const entry of newFiles) {
  const source=join(newRoot,entry.path);
  const dest=join(projectRoot,entry.path);
  if (!existsSync(source)) { failures.push(`Patch asset missing: ${entry.path}`); continue; }
  if (existsSync(dest) && !entry.optional && readFileSync(dest,'utf8')!==readFileSync(source,'utf8'))
    failures.push(`${entry.path}: a different version already exists; preserve it and reconcile manually`);
}
if (failures.length) {
  console.error(`INCOMPATIBLE (${failures.length} issues). NO SOURCE FILES MODIFIED.`);
  for (const f of failures) console.error(' -',f);
  process.exit(1);
}
if (checking) {
  console.log(`Compatible: ${operations.length} safe anchor replacements checked.`);
  console.log('No source files modified. Run --install to apply the combined patch.');
  process.exit(0);
}
for (const [rel,content] of changed) {
  const dest=join(projectRoot,rel);
  if (readFileSync(dest,'utf8')===content) continue;
  const temp=dest+`.v19-${process.pid}.tmp`;
  try {writeFileSync(temp,content,'utf8');renameSync(temp,dest);}
  finally {if(existsSync(temp))unlinkSync(temp);}
}
for (const entry of newFiles) {
  const source=join(newRoot,entry.path),dest=join(projectRoot,entry.path);
  if (!existsSync(dest)) { mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,readFileSync(source)); }
}
console.log('INSTALLED: MindTrack combined workflows v19 (walk-in link, modal close, rejected list, admin follow-ups).');
console.log('Next: node --test tests/mindTrackCombinedV19.test.mjs ; npm test ; npm run build');
