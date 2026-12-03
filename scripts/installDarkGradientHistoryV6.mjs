/** MindTrack PATCH v6: blue-gradient headings, readable dark rows, and history popup refresh.
 * Baseline: MindTrack All Revisions Consolidated Staging PATCH v5 installed.
 * Usage: node scripts/installDarkGradientHistoryV6.mjs --check | --install
 * Fails closed if any source differs; never changes database or private data.
 */
import { readFile, writeFile, access, copyFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mode=process.argv[2];
if(!['--check','--install'].includes(mode) || process.argv.length!==3){
  console.error('Usage: node scripts/installDarkGradientHistoryV6.mjs --check | --install');
  process.exit(2);
}
const normalize=text=>text.replace(/\r\n/g,'\n');
const sha=text=>createHash('sha256').update(text,'utf8').digest('hex');
const exists=async file=>{try{await access(file);return true;}catch{return false;}};
function safePath(relative){
  if(!relative||relative.startsWith('/')||relative.includes('..')||relative.includes('\\'))throw Error('Unsafe path: '+relative);
  const full=resolve(root,relative);
  if(!full.startsWith(root+sep))throw Error('Path outside project: '+relative);
  return full;
}
const manifest=JSON.parse(await readFile(safePath('assets/patches/darkGradientHistoryV6Operations.json'),'utf8'));
if(manifest.version!==1)throw Error('Unsupported manifest version');
const changes=[];
const problems=[];
for(const item of manifest.modified){
  const path=safePath(item.path);
  if(!await exists(path)){problems.push(item.path+': missing file');continue;}
  const original=await readFile(path,'utf8');
  const normalized=normalize(original);const digest=sha(normalized);
  if(digest===item.afterSha256)continue; // idempotent
  if(digest!==item.beforeSha256){problems.push(item.path+': differs from tested PATCH v4 source');continue;}
  const lines=normalized.split('\n');
  for(const op of [...item.changes].reverse()){
    if(!Number.isInteger(op.from)||!Number.isInteger(op.to)||op.from<0||op.to<op.from||op.to>lines.length)throw Error('Invalid patch hunk');
    lines.splice(op.from,op.to-op.from,...op.lines);
  }
  const updated=lines.join('\n');
  if(sha(updated)!==item.afterSha256)throw Error('Patch integrity check failed: '+item.path);
  changes.push({type:'modify',relative:item.path,path,body:original.includes('\r\n')?updated.replace(/\n/g,'\r\n'):updated});
}
for(const item of manifest.new){
  const content=normalize(await readFile(safePath(item.asset),'utf8'));
  if(sha(content)!==item.sha256)throw Error('Corrupted patch asset: '+item.asset);
  const path=safePath(item.path);
  if(await exists(path)){
    const digest=sha(normalize(await readFile(path,'utf8')));
    if(digest!==item.sha256)problems.push(item.path+': existing file differs');
  }else changes.push({type:'create',relative:item.path,path,body:content});
}
if(problems.length){
  console.error('INCOMPATIBLE — nothing changed:');
  for(const problem of problems)console.error(' - '+problem);
  process.exit(1);
}
const countModified=changes.filter(item=>item.type==='modify').length;
const countCreated=changes.filter(item=>item.type==='create').length;
if(mode==='--check'){
  console.log(`Compatible. ${countModified} existing file(s) to update, ${countCreated} new file(s) to create.`);
  if(!changes.length)console.log('Already installed. No pending changes.');
}else{
  // Backup all originals before modifying any source file.
  for(const item of changes.filter(item=>item.type==='modify')){
    const backup=item.path+'.before-dark-history-v6.bak';
    if(!await exists(backup))await copyFile(item.path,backup);
  }
  for(const item of changes){
    await mkdir(dirname(item.path),{recursive:true});
    await writeFile(item.path,item.body,'utf8');
  }
  console.log(`Installed (${countModified} updated, ${countCreated} created).`);
  console.log('Run node --test tests/darkGradientHistoryV6.test.mjs, npm test, npm run build before staging push.');
}
