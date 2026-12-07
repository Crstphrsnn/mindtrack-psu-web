/**
 * MindTrack additive patch installer (2026): referral, email notification,
 * idle session, and inclusive registration updates.
 * Run from project root: node scripts/installReferralEmailIdleGender.mjs --check / --install
 * This is deliberately fail-closed: it refuses unknown or customized source files.
 */
import { readFile, writeFile, access, copyFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = join(root, 'assets/patches/referralEmailIdleGenderOperations.json');
const mode = process.argv[2];
if (!['--check', '--install'].includes(mode)) {
  console.error('Usage: node scripts/installReferralEmailIdleGender.mjs --check | --install');
  process.exit(2);
}
const normalize = text => text.replace(/\r\n/g, '\n');
const hash = text => createHash('sha256').update(text,'utf8').digest('hex');
const exists = async path => { try { await access(path); return true; } catch { return false; } };
const confined = relative => {
  if (relative.startsWith('/') || relative.startsWith('\\') || relative.includes('..') || relative.includes('\\'))
    throw new Error(`Invalid patch asset path: ${relative}`);
  return join(root, relative);
};
const manifest = JSON.parse(await readFile(manifestPath,'utf8'));
if (manifest.version !== 1) throw new Error('Unsupported patch version.');
const actions=[];const conflicts=[];
for (const item of manifest.modified) {
  const path=confined(item.path);
  if (!await exists(path)) { conflicts.push(`${item.path}: expected existing file is missing`); continue; }
  const original=await readFile(path,'utf8');
  const current=normalize(original);
  const currentHash=hash(current);
  if (currentHash === item.afterSha256) continue;
  if (currentHash !== item.beforeSha256) {
    conflicts.push(`${item.path}: source differs from tested baseline; patch not applied`);
    continue;
  }
  const lines=current.split('\n');
  for (const operation of [...item.changes].reverse()) {
    if (operation.from < 0 || operation.to > lines.length || operation.from > operation.to)
      throw new Error(`Invalid patch operation: ${item.path}`);
    lines.splice(operation.from, operation.to-operation.from, ...operation.lines);
  }
  const patched=lines.join('\n');
  if (hash(patched) !== item.afterSha256) throw new Error(`Patch integrity failure: ${item.path}`);
  const eol=original.includes('\r\n') ? '\r\n' : '\n';
  actions.push({type:'modify', path, relative:item.path, body:eol==='\n' ? patched : patched.replace(/\n/g,eol)});
}
for (const item of manifest.new) {
  const path=confined(item.path);
  const asset=confined(item.asset);
  const data=normalize(await readFile(asset,'utf8'));
  if (hash(data)!==item.sha256) throw new Error(`Patch asset is corrupt: ${item.asset}`);
  if (await exists(path)) {
    const original=normalize(await readFile(path,'utf8'));
    if (hash(original)!==item.sha256) conflicts.push(`${item.path}: destination exists and differs`);
  } else actions.push({type:'create', path, relative:item.path, body:data});
}
if (conflicts.length) {
  console.error('INCOMPATIBLE. Existing source files were not modified:');
  for (const line of conflicts) console.error(' - '+line);
  console.error('Install the prior Student Remarks/Admin Read-Only and Approved Transfer patches, or review your local changes before retrying.');
  process.exitCode=1;
} else {
  const changed=actions.filter(a=>a.type==='modify').length;
  const created=actions.filter(a=>a.type==='create').length;
  if (mode==='--check') {
    console.log(`Compatible. ${changed} existing file(s) to update, ${created} new file(s) to create.`);
    console.log('Referral categories, email notification outbox, idle-session enforcement and gender-sensitive registration ready.');
  } else {
    // Preflight of every file above must succeed before touching any source.
    for (const action of actions) {
      await mkdir(dirname(action.path),{recursive:true});
      if (action.type==='modify') {
        const backup=action.path+'.before-referral-email-idle.bak';
        if (!await exists(backup)) await copyFile(action.path,backup);
      }
      await writeFile(action.path,action.body,'utf8');
    }
    console.log(`Installed (${changed} updated file(s), ${created} created file(s)).`);
    console.log('No database schema migration. Configure Gmail/SMTP and matching idle-minute settings on Railway before testing.');
    console.log('Run node --test tests/referralEmailIdleGender.test.mjs, npm test, npm run build.');
  }
}
