#!/usr/bin/env node
// Small, additive, idempotent patch. Usage: node scripts/installWalkinPaleContrastV11.mjs --check | --install
import fs from 'node:fs';
import path from 'node:path';

const mode=process.argv[2];
if (!['--check','--install'].includes(mode)) {
  console.error('Usage: node scripts/installWalkinPaleContrastV11.mjs --check | --install');
  process.exit(2);
}
const root=process.cwd();
const main=path.join(root,'src','main.jsx');
const stylesheet=path.join(root,'src','mindtrack-walkin-pale-contrast-v11.css');
const inventory=path.join(root,'src','pages','counselor','IndividualInventory.jsx');
const importLine='import "./mindtrack-walkin-pale-contrast-v11.css";';
const fail=(message)=>{console.error('INCOMPATIBLE: '+message+'\nNo existing project files modified.');process.exit(1)};
if(!fs.existsSync(main)||!fs.existsSync(inventory)||!fs.existsSync(stylesheet)) fail('Expected main.jsx, Walk-in Counseling and v11 CSS file. Extract ZIP at the repository root.');
const original=fs.readFileSync(main,'utf8');
const walkin=fs.readFileSync(inventory,'utf8');
if(!walkin.includes('inventory-modal-head')||!walkin.includes('inventory-modal')) fail('Walk-in Counseling modal markup differs. No blind CSS patch applied.');
const already=original.includes('mindtrack-walkin-pale-contrast-v11.css');
const renderAnchor=/^(?:\s*)ReactDOM\.createRoot\s*\(/gm;
const matches=[...original.matchAll(renderAnchor)];
if (!already && matches.length!==1) fail('Could not safely identify the ReactDOM.createRoot anchor in src/main.jsx.');
const updated=already?original:original.slice(0,matches[0].index)+importLine+'\n\n'+original.slice(matches[0].index);
if(mode==='--check') {
  console.log(already ? 'Compatible. Already installed. No source changes required.' : 'Compatible. 1 source file to update (src/main.jsx), 1 new stylesheet already extracted.');
  process.exit(0);
}
if(already) {console.log('Already installed. No source changes.');process.exit(0);}
// Backup only if source file differs and the original backup name is unused.
const backup=main+'.before-walkin-v11.bak';
if(fs.existsSync(backup)) fail('Backup file already exists: '+path.relative(root,backup)+'. Rename it manually after reviewing before retrying.');
fs.copyFileSync(main,backup,fs.constants.COPYFILE_EXCL);
const tmp=main+'.v11.tmp';
try {fs.writeFileSync(tmp,updated,'utf8');fs.renameSync(tmp,main);}
catch(err) {try{fs.rmSync(tmp,{force:true})}catch{};fail('Failed to update main.jsx safely: '+err.message)}
console.log('Installed. Added one CSS import to src/main.jsx. Original backup: '+path.relative(root,backup));
