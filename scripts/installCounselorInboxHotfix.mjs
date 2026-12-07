// Safe, source-aware installer for MindTrack MySQL PWA. No database migration.
// Run from repository root. --check prints plan without changes; --install makes backups.
import { readFile, writeFile, copyFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const mode = process.argv[2];
if (!['--check','--install'].includes(mode)) {
  console.error('Usage: node scripts/installCounselorInboxHotfix.mjs --check|--install');
  process.exit(2);
}
const root=process.cwd();
const installerDir=dirname(fileURLToPath(import.meta.url));
const bundledRoot=resolve(installerDir,'../assets');
const path=f=>join(root,f);
const toLF=s=>s.replace(/\r\n/g,'\n');
const exists=async p=>access(p).then(()=>true).catch(()=>false);
const replacements=new Map();
const originals=new Map();
const additions=new Map();
const appFile='server/app.js';
const originalApp=await readFile(path(appFile),'utf8');
originals.set(appFile,originalApp);
let app=toLF(originalApp);
if (!app.includes('MINDTRACK_INCOMING_COUNSELOR_NOTIFICATIONS_V1')) {
  const anchor="import { pool, transaction, row, saveDoc } from './db.js';";
  if (!app.includes(anchor)) throw new Error('Cannot locate server/db import. Unsupported app.js version; no files were changed.');
  if (!app.includes("from './incomingCounselorNotifications.js'")) {
    app=app.replace(anchor,anchor+"\nimport { persistIncomingCounselorNotifications } from './incomingCounselorNotifications.js'; // MINDTRACK_INCOMING_COUNSELOR_NOTIFICATIONS_V1");
  }
  const start=app.indexOf("app.post('/api/docs/commit'");
  const end=app.indexOf('const __dirname=',start);
  if(start<0 || end<0) throw new Error('Cannot locate docs commit handler; no files changed.');
  let section=app.slice(start,end);
  const existingStatusHook='await persistStatusNotifications(conn,req.user,beforeMap,afterMap,sorted);';
  if(section.includes(existingStatusHook)) {
    if (section.indexOf(existingStatusHook)!==section.lastIndexOf(existingStatusHook)) throw new Error('Ambiguous duplicate status hook.');
    section=section.replace(existingStatusHook,existingStatusHook+"\n      await persistIncomingCounselorNotifications(conn,req.user,beforeMap,afterMap,sorted);");
  } else {
    const anchorEnd="      }\n    });\n    res.json({ ok:true });";
    if(!section.includes(anchorEnd) || section.indexOf(anchorEnd)!==section.lastIndexOf(anchorEnd)) throw new Error('Cannot locate unique transaction ending. No files changed.');
    section=section.replace(anchorEnd,"      }\n      await persistStatusNotifications(conn,req.user,beforeMap,afterMap,sorted);\n      await persistIncomingCounselorNotifications(conn,req.user,beforeMap,afterMap,sorted);\n    });\n    res.json({ ok:true });");
    if(!app.includes("from './statusNotifications.js'")) {
      const old="import { persistIncomingCounselorNotifications } from './incomingCounselorNotifications.js'; // MINDTRACK_INCOMING_COUNSELOR_NOTIFICATIONS_V1";
      app=app.replace(old,"import { persistStatusNotifications } from './statusNotifications.js';\n"+old);
    }
  }
  // Import insertion above may change string offsets; recalculate before replacing handler.
  const actualStart=app.indexOf("app.post('/api/docs/commit'");
  const actualEnd=app.indexOf('const __dirname=',actualStart);
  app=app.slice(0,actualStart)+section+app.slice(actualEnd);
}
if(!app.includes("persistIncomingCounselorNotifications(conn,req.user,beforeMap,afterMap,sorted)")) throw new Error('Notification hook failed validation. No changes written.');
if(!app.includes("from './incomingCounselorNotifications.js'")) throw new Error('Incoming import missing.');
replacements.set(appFile,app);
for (const file of ['server/incomingNotificationPlan.js','server/incomingCounselorNotifications.js']) {
  const wanted=await readFile(join(bundledRoot,file),'utf8');
  if(await exists(path(file))) {
    const already=await readFile(path(file),'utf8');
    if(toLF(already)!==toLF(wanted)) throw new Error(`${file} exists with different content. Do not overwrite; check manually.`);
  } else additions.set(file,wanted);
}
const statusFile='server/statusNotifications.js';
if (await exists(path(statusFile))) {
  const previous=await readFile(path(statusFile),'utf8');
  originals.set(statusFile,previous);
  let source=toLF(previous);
  if (source.includes('senderName: clean(sender.name)') && !/\b(?:const|function)\s+clean\s*(?:=|\()/.test(source)) {
    const marker="import { planStatusNotifications } from './statusNotificationPlan.js';";
    if(!source.includes(marker)) throw new Error('Status notifier differs; manual review required. No files changed.');
    source=source.replace(marker,marker+"\n\n// Hotfix: previous patch referenced clean() without defining it.\nconst clean = (value) => String(value ?? '').trim().slice(0,100);");
  }
  replacements.set(statusFile,source);
} else {
  additions.set(statusFile,await readFile(join(bundledRoot,statusFile),'utf8').then(s=>s.replace(
    "import { planStatusNotifications } from './statusNotificationPlan.js';",
    "import { planStatusNotifications } from './statusNotificationPlan.js';\n\nconst clean = (value) => String(value ?? '').trim().slice(0,100);"
  )));
}
const statusPlanFile='server/statusNotificationPlan.js';
if(!(await exists(path(statusPlanFile)))) additions.set(statusPlanFile,await readFile(join(bundledRoot,statusPlanFile),'utf8'));
const writes=[];
for(const [file,updated] of replacements) {
  const original=originals.get(file);
  if(!original) throw new Error(`Missing original buffer for ${file}`);
  const next=original.includes('\r\n')?updated.replace(/\n/g,'\r\n'):updated;
  if(next!==original) writes.push({file,contents:next,backup:true});
}
for(const [file,contents] of additions) writes.push({file,contents,backup:false});
if(mode==='--check') {
  console.log(`Compatible. ${writes.length} file(s) to change: ${writes.map(x=>x.file).join(', ') || '(already installed)'}`);
  console.log('No SQL migration needed. Use STAGING only.');
  process.exit(0);
}
for(const write of writes) {
  if(write.backup) await copyFile(path(write.file),path(write.file+'.before-inbox-hotfix.bak'));
  await writeFile(path(write.file),write.contents);
}
console.log(`Installed ${writes.length} file(s): ${writes.map(x=>x.file).join(', ') || '(already installed)'}`);
console.log('Backups: *.before-inbox-hotfix.bak. Do not commit backups.');
