/**
 * MindTrack: student session remarks + read-only Super Admin + renamed college.
 * Only changes files when ALL source-aware anchors validate. No database writes.
 * Usage: node scripts/installSessionRemarksAdminReadOnly.mjs --check|--install
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(scriptDir,'..');
const mode=process.argv[2];
if (!['--check','--install'].includes(mode)) {
  console.error('Usage: node scripts/installSessionRemarksAdminReadOnly.mjs --check|--install');
  process.exit(2);
}
const changes=JSON.parse(fs.readFileSync(path.join(root,'assets/patches/operations.json'),'utf8'));
const generatedModule='server/adminAssessmentView.js';
const moduleSource=fs.readFileSync(path.join(root,'assets/patches/adminAssessmentView.js'),'utf8');
const sources=new Map();
const originals=new Map();
const modified=new Set();
try {
  for(const op of changes) {
    const full=path.join(root,op.file);
    if(!sources.has(op.file)) {
      const raw=fs.readFileSync(full,'utf8');
      originals.set(op.file,raw);
      sources.set(op.file,raw.replace(/\r\n/g,'\n'));
    }
    const current=sources.get(op.file);
    const a=current.indexOf(op.old);
    const b=current.indexOf(op.new);
    if(b>=0) {
      // Already installed; newer text may itself contain a legacy prefix.
      continue;
    } else if(a>=0) {
      // A few legacy code fragments were present twice. Every op replaces the
      // first intended occurrence and later diffs are separately validated.
      sources.set(op.file,current.slice(0,a)+op.new+current.slice(a+op.old.length));
      modified.add(op.file);
    } else {
      throw new Error(`Not compatible: ${op.file} / ${op.description}. No files changed.`);
    }
  }
  const moduleTarget=path.join(root,generatedModule);
  const existing=fs.existsSync(moduleTarget) ? fs.readFileSync(moduleTarget,'utf8') : null;
  if(existing!==null && existing!==moduleSource) throw new Error('Existing server/adminAssessmentView.js differs. No files changed.');
  if(mode==='--check') {
    console.log(`Compatible. ${modified.size} existing file(s) to update, ${existing===null?'1 new server module':'existing module already present'}.`);
    console.log('Student remarks per session, Super Admin read-only permissions, and college-name alias are ready.');
    process.exit(0);
  }
  for(const [rel,newText] of sources) {
    if(!modified.has(rel)) continue;
    const original=originals.get(rel);
    const useCrLf=original.includes('\r\n');
    const updated=useCrLf?newText.replace(/\n/g,'\r\n'):newText;
    const full=path.join(root,rel);
    const backup=full+'.before-admin-readonly.bak';
    if(!fs.existsSync(backup)) fs.copyFileSync(full,backup);
    fs.writeFileSync(full,updated,'utf8');
  }
  if(existing===null) fs.writeFileSync(moduleTarget,moduleSource,'utf8');
  console.log(`Installed (${modified.size} updated file(s)); backup suffix: .before-admin-readonly.bak`);
  console.log('No database migration. Run tests and build before staging deployment.');
} catch(error) {
  console.error('Installation stopped safely:',error.message);
  process.exit(1);
}
