#!/usr/bin/env node
/** MindTrack v8 installer — exact SHA-256 baseline verification before writes.
 * Usage: node scripts/installCounselorContinuityV8.mjs --check|--install
 * Runs from MindTrack project root. Does not touch .env, MySQL, or old records.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root=process.cwd();
const manifestPath=path.join(root,'assets/patches/counselorContinuityV8/manifest.json');
const hash=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
const args=process.argv.slice(2);
if(args.length!==1||!['--check','--install'].includes(args[0])){
 console.error('Use --check or --install'); process.exit(2);
}
const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
const payloadRoot=path.join(root,manifest.payloadRoot);
const all=[...manifest.existing.map(e=>({...e,kind:'existing'})),
 ...manifest.added.map(e=>({...e,kind:'added'}))];
const decisions=[];
for(const item of all){
 const relative=item.path;
 if(path.isAbsolute(relative)||relative.split('/').some(p=>p==='..'||p===''||p==='.')||relative.includes('\\')){
  throw new Error(`Unsafe manifest path: ${relative}`);
 }
 const target=path.join(root,relative);
 const source=path.join(payloadRoot,relative);
 if(!fs.existsSync(source)||hash(fs.readFileSync(source))!==item.after){
  throw new Error(`Patch payload missing or corrupt: ${relative}`);
 }
 if(!fs.existsSync(target)){
  decisions.push({item,target,source,state:item.kind==='added'?'create':'INCOMPATIBLE: missing original'});
 }else{
  const actual=hash(fs.readFileSync(target));
  let state='INCOMPATIBLE: local file changed since baseline';
  if(actual===item.after) state='current';
  else if(item.kind==='existing'&&actual===item.before) state='update';
  decisions.push({item,target,source,state});
 }
}
const bad=decisions.filter(d=>d.state.startsWith('INCOMPATIBLE'));
const pending=decisions.filter(d=>['update','create'].includes(d.state));
for(const d of decisions) console.log(`${d.state.padEnd(14)} ${d.item.path}`);
if(bad.length){
 console.error(`INCOMPATIBLE: ${bad.length} file(s). Installation stopped without modifying files.`);
 console.error('Do not force overwrite: send this output and current git status to review.');
 process.exit(1);
}
console.log(`Compatible. ${pending.filter(d=>d.state==='update').length} existing file(s) to update, ${pending.filter(d=>d.state==='create').length} new file(s) to create.`);
if(args[0]==='--check'){if(!pending.length)console.log('Already installed. No pending changes.');process.exit(0);}
const changed=[];
try{
 for(const d of pending){
  fs.mkdirSync(path.dirname(d.target),{recursive:true});
  const old=d.state==='update'?fs.readFileSync(d.target):null;
  const backup=d.target+'.before-counselor-v8.bak';
  if(old&&!fs.existsSync(backup)) fs.writeFileSync(backup,old,{flag:'wx'});
  const temp=d.target+'.counselor-v8.tmp';
  fs.writeFileSync(temp,fs.readFileSync(d.source));
  try{fs.renameSync(temp,d.target);}catch(err){fs.rmSync(temp,{force:true}); throw err;}
  changed.push({target:d.target,old});
 }
 console.log('Installed. Run --check again, then npm test and npm run build before committing.');
}catch(error){
 for(const d of changed.reverse()){
  if(d.old)fs.writeFileSync(d.target,d.old);
  else fs.rmSync(d.target,{force:true});
 }
 console.error('Install failed. Reverted files modified in this run:',error.message);
 process.exit(1);
}
