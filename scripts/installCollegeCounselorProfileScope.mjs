/**
 * MindTrack: one installation for every college counselor.
 * Conservative text patcher: checks ALL anchors before modifying ANY source.
 * Usage: node scripts/installCollegeCounselorProfileScope.mjs --check|--install
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2];
if (!['--check', '--install'].includes(mode)) {
  console.error('Usage: node scripts/installCollegeCounselorProfileScope.mjs --check|--install');
  process.exit(2);
}
const importApp = 'import { isCollegeCounselorStudent } from "./utils/collegeCounselorStudentAccess.mjs";';
const importService = 'import { isCollegeCounselorStudent } from "../utils/collegeCounselorStudentAccess.mjs";';
const importSecurity = "import { isCollegeCounselorStudent } from '../src/utils/collegeCounselorStudentAccess.mjs';";
const targets = ['src/App.jsx', 'src/services/profileService.js', 'server/security.js'];
const helper = 'src/utils/collegeCounselorStudentAccess.mjs';
const helperPayload = fs.readFileSync(path.join(root, 'assets/src/utils/collegeCounselorStudentAccess.mjs'), 'utf8');

function requireOnce(source, original, replacement, description) {
  if (source.includes(replacement)) return source; // idempotent
  const count = source.split(original).length - 1;
  if (count !== 1) throw new Error(`${description}: expected 1 anchor, got ${count}. Stop; no files changed.`);
  return source.replace(original, replacement);
}
function patchApp(original) {
  let s = original;
  const start = s.indexOf('function UserProfilesContent({');
  const end = s.indexOf('// USER NOTIFICATIONS', start);
  if (start < 0 || end < 0) throw new Error('App.jsx UserProfilesContent section not recognized.');
  let section=s.slice(start,end);
  section=requireOnce(section,
    `return generalUserRole(\n          role\n        );`,
    `return generalUserRole(\n          role\n        ) && (isSuperAdmin || isCollegeCounselorStudent(account, currentUser));`,
    'App.jsx: role and college-filter');
  section=requireOnce(section,
    '`View users from ${currentUser.department} together with users formally transferred to you.`',
    '`View students registered in ${currentUser.department} and assigned to you.`',
    'App.jsx: title');
  section=requireOnce(section,
    'A Transferred indicator is shown in the list when the account is available through an approved counselor transfer.',
    '{isSuperAdmin ? "A Transferred indicator is shown for accounts accessible through an approved counselor transfer." : "Only students registered in your college and assigned to you are listed."}',
    'App.jsx: list help text');
  s=s.slice(0,start)+section+s.slice(end);
  if (!s.includes(importApp)) s=importApp+'\n'+s;
  return s;
}
function patchService(original) {
  let s=original;
  s=requireOnce(s,
    'return snap.docs.map(queryDocToRow).filter(row => row.disabled !== true);',
    `return snap.docs.map(queryDocToRow).filter(row =>\n    row.disabled !== true && (self.role !== 'counselor' || isCollegeCounselorStudent(row, self))\n  );`,
    'profileService.js: list filter');
  s=requireOnce(s,
    `if (self.role === "counselor" && self.id !== id && profile.assignedCounselorId !== self.id) {\n    throw new Error("Counselors can open only currently assigned student profiles.");\n  }`,
    `if (self.role === "counselor" && self.id !== id) {\n    // Re-read canonical server-authorized profile. Never trust the selected row.\n    const live = await getDoc(doc(db, "profiles", id));\n    const student = live.exists() ? { id, ...live.data() } : null;\n    if (!isCollegeCounselorStudent(student, self)) {\n      throw new Error("Counselors may open only assigned student profiles from their own college.");\n    }\n  }`,
    'profileService.js: detail guard');
  if (!s.includes(importService)) s=importService+'\n'+s;
  return s;
}
function patchSecurity(original) {
  let s=original;
  const anchor='  const consultation = async cid => (await lookup(\'consultations\', cid))?.data || {};';
  const inserted=`  // Only student profiles from the counselor's own college are visible.\n  // The college is obtained from the authenticated counselor's stored profile,\n  // never from a request parameter or client-supplied role.\n  const collegeStudentAssignedToMe = async uid => {\n    if (!isCounselor || !uid) return false;\n    const [target, ownProfile] = await Promise.all([profileOf(uid), profileOf(user.id)]);\n    return isCollegeCounselorStudent(\n      { ...target, id: uid },\n      { ...ownProfile, id: user.id, role: user.role }\n    );\n  };\n`;
  if (!s.includes('const collegeStudentAssignedToMe = async uid => {')) {
    const count=s.split(anchor).length-1;
    if (count !== 1) throw new Error(`security.js: lookup anchor unexpected (${count}).`);
    s=s.replace(anchor,inserted+anchor);
  }
  const old=`if (action === 'read') return self(user,id) || isAdmin || await assignedToMe(id);`;
  const updated=`if (action === 'read') return self(user,id) || isAdmin || await collegeStudentAssignedToMe(id);`;
  const countOld=s.split(old).length-1;
  const countNew=s.split(updated).length-1;
  // Exactly two occurrences belong to profiles & privateProfiles.
  // Do not modify assessmentLocks or other read rules.
  if (countNew !== 2) {
    const start=s.indexOf("    case 'profiles':");
    const end=s.indexOf("    case 'registrationPrivacyConsents':", start);
    if (start < 0 || end < 0) throw new Error('security.js: profile access cases missing.');
    let part=s.slice(start,end);
    const n=part.split(old).length-1;
    if (n!==2) throw new Error(`security.js: expected 2 profile read rules; found ${n}.`);
    part=part.replaceAll(old,updated);
    s=s.slice(0,start)+part+s.slice(end);
  }
  if (!s.includes(importSecurity)) s=importSecurity+'\n'+s;
  return s;
}
try {
  const oldTexts=new Map();
  const newTexts=new Map();
  const patchFunctions=[patchApp,patchService,patchSecurity];
  for (let i=0;i<targets.length;i++) {
    const relative=targets[i], file=path.join(root,relative);
    const original=fs.readFileSync(file,'utf8');
    const normalized=original.replace(/\r\n/g, '\n');
    const patched=patchFunctions[i](normalized);
    // Preserve the user's working-tree line endings (including Windows CRLF).
    const adapted=original.includes('\r\n') ? patched.replace(/\n/g, '\r\n') : patched;
    oldTexts.set(relative,original);
    newTexts.set(relative,adapted);
  }
  const helperPath=path.join(root,helper);
  if (fs.existsSync(helperPath) && fs.readFileSync(helperPath,'utf8')!==helperPayload) {
    throw new Error('Existing helper differs. Stop to protect changes.');
  }
  const changes=targets.filter(f=>newTexts.get(f)!==oldTexts.get(f));
  if (mode==='--check') {
    console.log('Compatible: all college-scoping anchors verified.');
    console.log('Files to update:', changes.length?changes.join(', '):'(already installed)');
    console.log('Shared policy:', fs.existsSync(helperPath)?'already present':'will be added');
    process.exit(0);
  }
  const changed=[];
  try {
    for (const relative of changes) {
      const target=path.join(root,relative);
      const backup=target+'.before-college-scope.bak';
      if (!fs.existsSync(backup)) fs.copyFileSync(target,backup,fs.constants.COPYFILE_EXCL);
      fs.writeFileSync(target,newTexts.get(relative),'utf8');
      changed.push(relative);
    }
    if (!fs.existsSync(helperPath)) {
      fs.mkdirSync(path.dirname(helperPath),{recursive:true});
      fs.writeFileSync(helperPath,helperPayload,'utf8');
    }
  } catch (writeError) {
    for (const relative of changed) fs.writeFileSync(path.join(root,relative),oldTexts.get(relative),'utf8');
    throw writeError;
  }
  console.log('Installed college-scoped counselor User Profiles for all colleges.');
  console.log('Updated:',changes.length?changes.join(', '):'(already installed)');
  console.log('No MySQL data was changed. Do not commit .bak files.');
} catch(err) {
  console.error('NOT installed:',err.message);
  process.exit(1);
}
