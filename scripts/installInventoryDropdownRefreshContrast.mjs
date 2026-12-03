/** MindTrack Inventory dropdown, page refresh and dark-mode contrast follow-up.
 * Tested on the previously installed All Revisions Consolidated PATCH baseline.
 * Run from repository root with --check or --install. Fails closed on local modifications.
 */
import { readFile, writeFile, access, copyFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mode=process.argv[2];
if (!['--check','--install'].includes(mode) || process.argv.length !== 3) {
  console.error('Usage: node scripts/installInventoryDropdownRefreshContrast.mjs --check | --install');
  process.exit(2);
}
const norm=s=>s.replace(/\r\n/g,'\n');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const exists=async p=>{try {await access(p);return true;}catch{return false;}};
const safe=rel=>{
  if (!rel || rel.startsWith('/') || rel.includes('..') || rel.includes('\\')) throw Error('Unsafe path: '+rel);
  const p=resolve(root,rel);
  if (!p.startsWith(root+sep)) throw Error('Outside project: '+rel);
  return p;
};
const manifest=JSON.parse(await readFile(safe('assets/patches/inventoryUiFollowupOperations.json'),'utf8'));
if (manifest.version!==1) throw Error('Unsupported manifest version');
const actions=[],problems=[];
for (const item of manifest.modified) {
  const path=safe(item.path);
  if (!await exists(path)) {problems.push(item.path+': missing'); continue;}
  const original=await readFile(path,'utf8'),now=norm(original),digest=sha(now);
  if (digest===item.afterSha256) continue;
  if (digest!==item.beforeSha256) {problems.push(item.path+': differs from tested baseline'); continue;}
  const lines=now.split('\n');
  for (const op of [...item.changes].reverse()) {
    if (op.from<0 || op.to<op.from || op.to>lines.length) throw Error('Invalid hunk: '+item.path);
    lines.splice(op.from,op.to-op.from,...op.lines);
  }
  const output=lines.join('\n');
  if (sha(output)!==item.afterSha256) throw Error('Integrity check failed: '+item.path);
  actions.push({type:'modify',path,rel:item.path,body:original.includes('\r\n')?output.replace(/\n/g,'\r\n'):output});
}
for (const item of manifest.new) {
  const asset=norm(await readFile(safe(item.asset),'utf8'));
  if (sha(asset)!==item.sha256) throw Error('Corrupt asset: '+item.asset);
  const path=safe(item.path);
  if (await exists(path)) {
    if (sha(norm(await readFile(path,'utf8')))!==item.sha256) problems.push(item.path+': exists with different content');
  } else actions.push({type:'create',path,rel:item.path,body:asset});
}
if (problems.length) {
  console.error('INCOMPATIBLE — nothing changed:');
  for (const p of problems) console.error(' - '+p);
  process.exit(1);
}
const modified=actions.filter(a=>a.type==='modify').length;
const added=actions.filter(a=>a.type==='create').length;
if (mode==='--check') {
  console.log(`Compatible. ${modified} existing file(s) to update, ${added} new file(s) to create.`);
  if (!modified && !added) console.log('Already installed. No pending changes.');
} else {
  for (const item of actions) {
    await mkdir(dirname(item.path),{recursive:true});
    if (item.type==='modify') {
      const backup=item.path+'.before-inventory-ui-followup.bak';
      if (!await exists(backup)) await copyFile(item.path,backup);
    }
    await writeFile(item.path,item.body,'utf8');
  }
  console.log(`Installed (${modified} updated, ${added} created).`);
  console.log('Run node --test tests/inventoryDropdownRefreshContrast.test.mjs, npm test, npm run build.');
}
