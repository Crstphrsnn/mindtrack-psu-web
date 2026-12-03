/**
 * MindTrack counselor User Profiles: show real registered PSU students only.
 * Excludes synthetic @mindtrack.test demo students from counselor User Profiles,
 * without deleting accounts or changing counselor access to assessments/consultations.
 * Usage: node scripts/installRegisteredStudentsOnly.mjs --check|--install
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const mode=process.argv[2];
if (!['--check','--install'].includes(mode)) {
  console.error('Usage: node scripts/installRegisteredStudentsOnly.mjs --check|--install');
  process.exit(2);
}
const paths={
  policy:'src/utils/collegeCounselorStudentAccess.mjs',
  service:'src/services/profileService.js',
  app:'src/App.jsx',
};
const importApp='import { isCollegeCounselorStudent } from "./utils/collegeCounselorStudentAccess.mjs";';
const importService='import { isCollegeCounselorStudent } from "../utils/collegeCounselorStudentAccess.mjs";';
const importAppNew='import { isCollegeCounselorStudent, isRegisteredCollegeStudent } from "./utils/collegeCounselorStudentAccess.mjs";';
const importServiceNew='import { isCollegeCounselorStudent, isRegisteredCollegeStudent } from "../utils/collegeCounselorStudentAccess.mjs";';
const helperFn=`\n/**
 * Use only for Counselor > User Profiles lists.
 * Synthetic demo students remain accessible in assessment/counseling test workflows.
 * Never use this filter for permissions: those use isCollegeCounselorStudent.
 */
export function isRegisteredCollegeStudent(student, counselor) {
  if (!isCollegeCounselorStudent(student, counselor)) return false;
  const email=String(student.email ?? '').trim().toLowerCase();
  // Only real institutional registration records belong on the counselor user list.
  return email.endsWith('@psu.edu.ph');
}
`;
function once(s,oldCode,newCode,desc) {
  if(s.includes(newCode)) return s;
  const count=s.split(oldCode).length-1;
  if(count!==1) throw new Error(`${desc}: expected exactly 1 matching old code, found ${count}. No changes made.`);
  return s.replace(oldCode,newCode);
}
function patchPolicy(s){
  if(!s.includes('export function isCollegeCounselorStudent(')) throw new Error('College-scoped policy not installed. Install previous college-scope patch first.');
  if(s.includes('export function isRegisteredCollegeStudent(')) return s;
  return s.trimEnd()+'\n'+helperFn;
}
function patchApp(s){
  if(!s.includes('function UserProfilesContent({')) throw new Error('UserProfilesContent missing.');
  let updated=once(s,importApp,importAppNew,'App: college access import');
  // Only change the counselor User Profiles list predicate; never alter permissions elsewhere.
  updated=once(updated,'isCollegeCounselorStudent(account, currentUser)','isRegisteredCollegeStudent(account, currentUser)','App: User Profiles filter');
  return updated;
}
function patchService(s){
  let updated=once(s,importService,importServiceNew,'profileService: access import');
  updated=once(updated,'isCollegeCounselorStudent(row, self)','isRegisteredCollegeStudent(row, self)','profileService: User Profiles list filter');
  return updated;
}
const recipes={policy:patchPolicy,service:patchService,app:patchApp};
try {
  const changes=[]; const originals=new Map();const after=new Map();
  for(const [key,rel] of Object.entries(paths)){
    const file=path.join(root,rel);
    if(!fs.existsSync(file)) throw new Error(`${rel} missing.`);
    const old=fs.readFileSync(file,'utf8');
    const newNormalized=recipes[key](old.replace(/\r\n/g,'\n'));
    const next=old.includes('\r\n')?newNormalized.replace(/\n/g,'\r\n'):newNormalized;
    originals.set(rel,old);after.set(rel,next);
    if(old!==next) changes.push(rel);
  }
  if(mode==='--check'){
    console.log('Compatible: synthetic demo students can be hidden safely from Counselor User Profiles.');
    console.log(changes.length?`Files to update: ${changes.join(', ')}`:'Already installed; no changes needed.');
    process.exit(0);
  }
  const backups=[]; const written=[];
  try{
    for(const rel of changes){
      const file=path.join(root,rel),backup=file+'.before-registered-only.bak';
      if(!fs.existsSync(backup)) {fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL);backups.push(backup);}
      fs.writeFileSync(file,after.get(rel));written.push(rel);
    }
  }catch(e){
    for(const rel of written) fs.writeFileSync(path.join(root,rel),originals.get(rel));
    throw e;
  }
  console.log(changes.length?`Installed: ${changes.join(', ')}`:'Already installed; no changes needed.');
  console.log('No database records or counselor case-workflow permissions changed. Do not commit .bak files.');
}catch(e){console.error('NOT installed:',e.message);process.exit(1);}
