/** MindTrack 2026 Individual Inventory / reviewer feedback staging patch.
 * Run: node scripts/installIndividualInventoryReview.mjs --check | --install
 * Does not overwrite diverged source. Backups before every first modification.
 */
import { readFile,writeFile,access,copyFile,mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname,join,resolve,sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const flag=process.argv[2];
if (!['--check','--install'].includes(flag) || process.argv.length!==3) {
  console.error('Usage: node scripts/installIndividualInventoryReview.mjs --check | --install');process.exit(2);
}
const norm=s=>s.replace(/\r\n/g,'\n');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const exists=async p=>{try{await access(p);return true;}catch{return false;}};
const confined=rel=>{
  if (!rel || rel.startsWith('/') || rel.includes('..') || rel.includes('\\')) throw new Error(`Invalid patch path: ${rel}`);
  const full=resolve(root,rel);
  if (!full.startsWith(root+sep)) throw new Error('Unsafe patch path');
  return full;
};
const manifest=JSON.parse(await readFile(join(root,'assets/patches/individualInventoryReviewOperations.json'),'utf8'));
if (manifest.version!==1) throw new Error('Unsupported patch version');
const actions=[],conflicts=[];
for (const item of manifest.modified) {
  const path=confined(item.path);
  if (!await exists(path)){conflicts.push(`${item.path} missing`);continue;}
  const original=await readFile(path,'utf8');const current=norm(original);const hash=sha(current);
  if (hash===item.afterSha256) continue;
  if (hash!==item.beforeSha256){conflicts.push(`${item.path} differs from tested baseline`);continue;}
  const lines=current.split('\n');
  for (const op of [...item.changes].reverse()) {
    if (op.from<0 || op.to<op.from || op.to>lines.length) throw new Error(`Invalid patch operation: ${item.path}`);
    lines.splice(op.from,op.to-op.from,...op.lines);
  }
  const result=lines.join('\n');
  if (sha(result)!==item.afterSha256) throw new Error(`Integrity failure: ${item.path}`);
  actions.push({type:'modify',path,rel:item.path,body:original.includes('\r\n')?result.replace(/\n/g,'\r\n'):result});
}
for (const item of manifest.new){
  const path=confined(item.path),asset=confined(item.asset),content=norm(await readFile(asset,'utf8'));
  if (sha(content)!==item.sha256) throw new Error(`Corrupt asset: ${item.asset}`);
  if (await exists(path)) {
    if (sha(norm(await readFile(path,'utf8')))!==item.sha256) conflicts.push(`${item.path} pre-exists with different content`);
  } else actions.push({type:'create',path,rel:item.path,body:content});
}
if(conflicts.length){
  console.error('INCOMPATIBLE. No source files changed:');
  for(const problem of conflicts) console.error(' - '+problem);
  console.error('Use the tested staging baseline; do not force this installer on an updated branch.');
  process.exit(1);
}
const m=actions.filter(a=>a.type==='modify').length,n=actions.filter(a=>a.type==='create').length;
if(flag==='--check'){
  console.log(`Compatible. ${m} existing file(s) to update, ${n} new file(s) to create.`);
  if(!m && !n) console.log('Already installed. No changes needed.');
} else {
  for(const item of actions){
    await mkdir(dirname(item.path),{recursive:true});
    if(item.type==='modify'){
      const backup=item.path+'.before-inventory-review.bak';
      if(!await exists(backup)) await copyFile(item.path,backup);
    }
    await writeFile(item.path,item.body,'utf8');
  }
  console.log(`Installed (${m} updated, ${n} created). Backups use .before-inventory-review.bak.`);
  console.log('No database schema migration. Run tests/build before Railway staging deployment.');
}
