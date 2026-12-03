import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=new Set(process.argv.slice(2));
if ((args.has('--check') && args.has('--install')) || (!args.has('--check') && !args.has('--install')) || [...args].some(x=>!['--check','--install'].includes(x))) {
  console.error('Usage: node scripts/installApprovedTransferFix.mjs --check|--install');
  process.exit(2);
}
const norm=value=>value.replace(/\r\n/g,'\n');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'assets/patches/approvedTransferOperations.json'),'utf8'));
const newFiles=[
  'server/transferApproval.mjs',
  'tests/approvedTransferOwnership.test.mjs',
];
const staged=new Map();
const statuses=[];
try {
  for(const {file,edits} of manifest.files) {
    const full=path.resolve(root,file);
    if(!full.startsWith(root+path.sep) || !fs.existsSync(full)) throw Error(`Missing required project file: ${file}`);
    const raw=fs.readFileSync(full,'utf8');
    let content=norm(raw);
    let pending=0;
    for(const [index,{before,after}] of edits.entries()) {
      // Prefer the applied version; it can contain the original as a substring.
      const applied=content.includes(after);
      if(applied) continue;
      if(!content.includes(before)) throw Error(`Incompatible ${file}, hunk ${index+1}. Do not install over a changed version.`);
      if(content.split(before).length!==2) throw Error(`Ambiguous patch anchor in ${file}, hunk ${index+1}.`);
      content=content.replace(before,after);
      pending++;
    }
    if(pending) {
      const final=raw.includes('\r\n') ? content.replace(/\n/g,'\r\n') : content;
      staged.set(file,final);
    }
    statuses.push([file,pending]);
  }
  for(const file of newFiles) {
    const source=path.join(root,'assets/patches/approvedTransferNew',file);
    if(!fs.existsSync(source)) throw Error(`Missing patch payload: ${file}`);
    const target=path.resolve(root,file);
    if(!target.startsWith(root+path.sep)) throw Error(`Invalid patch destination: ${file}`);
    const expected=fs.readFileSync(source,'utf8');
    if(fs.existsSync(target)) {
      if(norm(fs.readFileSync(target,'utf8'))!==norm(expected)) throw Error(`Incompatible preexisting file: ${file}`);
    } else staged.set(file,expected);
  }
  if(args.has('--check')) {
    const changes=statuses.filter(([,n])=>n).length;
    const newCount=newFiles.filter(f=>staged.has(f)).length;
    console.log(`Compatible. ${changes} existing file(s) to update, ${newCount} new file(s) to create.`);
    if(changes===0 && newCount===0) console.log('Already installed. Nothing else to change.');
    else console.log('Ready for transfer ownership, cases, and schedule fix.');
    process.exit(0);
  }
  for(const [file,updated] of staged) {
    const full=path.resolve(root,file);
    fs.mkdirSync(path.dirname(full),{recursive:true});
    if(fs.existsSync(full)) {
      const bak=full+'.before-transfer-fix.bak';
      if(!fs.existsSync(bak)) fs.copyFileSync(full,bak);
    }
    fs.writeFileSync(full,updated,'utf8');
  }
  console.log(`Installed (${staged.size} file(s) changed). Backups use .before-transfer-fix.bak`);
  console.log('No database migration. Run tests/build and deploy staging.');
} catch(error) {
  console.error('Installation stopped safely:',error.message);
  process.exit(1);
}
