// Source-aware installer. Checks all anchors before changing any file.
// Usage: node scripts/installNotificationAndRejectFix.mjs --check
//        node scripts/installNotificationAndRejectFix.mjs --install
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const mode = process.argv[2];
if (!['--check','--install'].includes(mode)) {
  console.error('Usage: node scripts/installNotificationAndRejectFix.mjs --check|--install');
  process.exit(1);
}
const files = new Map();
const originals = new Map();
for (const file of ['server/app.js','server/schema.sql','src/App.jsx','src/services/accountApprovalService.js','src/pages/auth/Login.jsx','src/styles.css']) {
  const raw = await readFile(join(root, file), 'utf8');
  originals.set(file, raw);
  files.set(file, raw.replace(/\r\n/g, '\n'));
}
function requireOnce(text, token, location) {
  if (!text.includes(token)) throw new Error(`Required anchor missing in ${location}: ${token.slice(0,75)}`);
  if (text.indexOf(token) !== text.lastIndexOf(token)) throw new Error(`Ambiguous duplicated anchor in ${location}: ${token.slice(0,75)}`);
}
function replaceOnce(text, oldText, newText, file) {
  requireOnce(text, oldText, file);
  return text.replace(oldText, newText);
}
function inRegion(full, startAnchor, endAnchor, mutate, file) {
  const a = full.indexOf(startAnchor);
  const b = full.indexOf(endAnchor, a + startAnchor.length);
  if (a < 0 || b < 0) throw new Error(`Cannot locate ${startAnchor} region in ${file}`);
  const before = full.slice(a,b);
  return full.slice(0,a)+mutate(before)+full.slice(b);
}
const remark = '\n// MINDTRACK_STATUS_NOTIFICATIONS_V1';
let app = files.get('server/app.js');
if (!app.includes('MINDTRACK_STATUS_NOTIFICATIONS_V1')) {
  app = replaceOnce(app,"import { pool, transaction, row, saveDoc } from './db.js';",
    "import { pool, transaction, row, saveDoc } from './db.js';\nimport { persistStatusNotifications } from './statusNotifications.js';"+remark,'server/app.js');
  app = inRegion(app,"app.post('/api/docs/commit'","const __dirname=",section=> {
    const anchor="      }\n    });\n    res.json({ ok:true });";
    return replaceOnce(section,anchor,"      }\n      // Server-owned status notifications, committed atomically with the status update.\n      await persistStatusNotifications(conn,req.user,beforeMap,afterMap,sorted);\n    });\n    res.json({ ok:true });",'server/app.js docs/commit');
  },'server/app.js');
}
if (!app.includes('MINDTRACK_REJECT_APPROVAL_V1')) {
  app = inRegion(app,"app.post('/api/accounts/:id/approve'","const SERVER_TIMESTAMP", section => {
    return replaceOnce(section,
      "      if (!account) throw httpError(404,'account/not-found','Account not found.');",
      "      if (!account) throw httpError(404,'account/not-found','Account not found.');\n      if (account.approval_status !== 'Pending approval' || account.disabled) throw httpError(409,'account/not-pending','Only pending, enabled accounts can be approved.');\n      if (!account.email_verified_at) throw httpError(409,'account/email-unverified','The applicant must verify their email before approval.');",
      'server/app.js approve');
  },'server/app.js');
  const route = `// MINDTRACK_REJECT_APPROVAL_V1\napp.post('/api/accounts/:id/reject', requireSession, requireAdmin, async (req,res,next) => {\n  try {\n    const id = str(req.params.id,128);\n    const reason = str(req.body?.reason,500);\n    if (!id) throw httpError(400,'account/missing-id','Account ID required.');\n    await transaction(async conn => {\n      const [[account] = []] = await conn.execute('SELECT * FROM accounts WHERE id=? FOR UPDATE',[id]);\n      if (!account) throw httpError(404,'account/not-found','Account not found.');\n      if (account.role === 'super_admin') throw httpError(403,'account/admin-protected','A Super Admin account cannot be rejected.');\n      if (account.approval_status !== 'Pending approval' || account.disabled)\n        throw httpError(409,'account/not-pending','Only pending, enabled accounts can be rejected.');\n      const prev = await row(conn,'profiles',id,true);\n      if (!prev) throw httpError(404,'profile/not-found','Account profile not found.');\n      const now = new Date().toISOString();\n      // Rejected registrations are preserved for the audit trail, never deleted.\n      await saveDoc(conn,'profiles',id,{...prev.data,approvalStatus:'Rejected',disabled:true,\n        rejectionReason:reason,rejectedBy:req.user.id,rejectedAt:now,updatedAt:now},prev);\n      await conn.execute(\"UPDATE accounts SET approval_status='Rejected', disabled=1 WHERE id=?\",[id]);\n      await conn.execute('DELETE FROM sessions WHERE account_id=?',[id]);\n    });\n    res.json({ok:true,status:'Rejected'});\n  } catch (error) { next(error); }\n});\n\n`;
  app = replaceOnce(app,'const SERVER_TIMESTAMP =',route+'const SERVER_TIMESTAMP =','server/app.js');
  const loginMarker = "    if (!account.email_verified_at) throw httpError(403,'auth/email-not-verified','Verify your PSU institutional email before logging in.');";
  app = replaceOnce(app, loginMarker,
    "    if (account.approval_status === 'Rejected') throw httpError(403,'auth/account-rejected','Your registration was not approved. Contact the Guidance Office for further assistance.');\n"+loginMarker,'server/app.js login');
}
files.set('server/app.js',app);
let schema = files.get('server/schema.sql');
if (!schema.includes("'Rejected'")) {
  schema = replaceOnce(schema,"approval_status ENUM('Pending approval','Approved')",
    "approval_status ENUM('Pending approval','Approved','Rejected')",'server/schema.sql');
}
files.set('server/schema.sql',schema);
let service = files.get('src/services/accountApprovalService.js');
if (!service.includes('rejectMindTrackAccount')) {
  service += `\n// MINDTRACK_REJECT_APPROVAL_V1\nexport async function rejectMindTrackAccount(userId, reason = '') {\n  await requireRole('super_admin');\n  if (!userId) throw new Error('User ID is required.');\n  await api(\`/accounts/\${encodeURIComponent(userId)}/reject\`,{method:'POST',body:{reason:String(reason).trim().slice(0,500)}});\n  dispatchMindTrackEvent('mindtrack:profiles-changed');\n  dispatchMindTrackEvent('mindtrack:account-approvals-changed');\n  dispatchMindTrackEvent('mindtrack:mysql-changed');\n  return true;\n}\n`;
}
files.set('src/services/accountApprovalService.js',service);
let login = files.get('src/pages/auth/Login.jsx');
if (!login.includes('auth/account-rejected')) {
  const loginAnchor='      } else if (\n        err.code ===\n        "auth/account-pending-approval"';
  requireOnce(login,loginAnchor,'src/pages/auth/Login.jsx');
  login=login.replace(loginAnchor,`      } else if (err.code === "auth/account-rejected") {\n        setError("Your registration was not approved. Please contact the Guidance Office for assistance.");\n\n${loginAnchor}`);
}
files.set('src/pages/auth/Login.jsx',login);
let css=files.get('src/styles.css');
if (!css.includes('MINDTRACK_REJECT_APPROVAL_V1')) {
  css += `\n/* MINDTRACK_REJECT_APPROVAL_V1 */\n.account-approval-badge.rejected { border:1px solid #e7afb2;background:#fce9e9;color:#982b32; }\n.admin-user-profile-reject-action { color:#a32932 !important; }\n`;
}
files.set('src/styles.css',css);
let jsx=files.get('src/App.jsx');
if (!jsx.includes('MINDTRACK_REJECT_APPROVAL_V1')) {
  jsx=replaceOnce(jsx,'  listAccountApprovalStatuses,\n  approveMindTrackAccount\n',
    '  listAccountApprovalStatuses,\n  approveMindTrackAccount,\n  rejectMindTrackAccount // MINDTRACK_REJECT_APPROVAL_V1\n', 'src/App.jsx');
  jsx=jsx.replaceAll('  const [approvingAccountId, setApprovingAccountId] = useState("");',
    '  const [approvingAccountId, setApprovingAccountId] = useState("");\n  const [rejectingAccountId, setRejectingAccountId] = useState("");');
  // Both Accounts and UserProfiles must handle the same secure reject action.
  const rejectAction = `  async function rejectAccount(account) {\n    if (!isSuperAdmin || !account?.id || approvingAccountId || rejectingAccountId) return;\n    if (accountApprovalStatus(account) !== "Pending approval") return;\n    const reason = window.prompt(\`Optional reason for rejecting \${account.name || "this account"}:\`, "");\n    if (reason === null) return;\n    if (reason.length > 500) { setApprovalError("Reason cannot exceed 500 characters."); return; }\n    if (!window.confirm(\`Reject registration for \${account.name || "this account"}? This prevents login but retains the application record.\`)) return;\n    setRejectingAccountId(account.id);\n    setApprovalMessage(""); setApprovalError("");\n    try {\n      await rejectMindTrackAccount(account.id, reason);\n      setApprovalStatuses(current => current.map(row =>\n        String(row.user_id || row.userId || "") === String(account.id) ? { ...row, status:"Rejected" } : row));\n      setApprovalMessage(\`\${account.name || "Account"} rejected. The registration record was kept for audit.\`);\n    } catch (error) { setApprovalError(error?.message || "Could not reject the account."); }\n    finally { setRejectingAccountId(""); }\n  }\n\n`;
  const rejectedButton = `{isSuperAdmin && accountApprovalStatus(account) === "Pending approval" && (\n                                  <button type="button" className="text-button admin-user-profile-reject-action"\n                                    disabled={Boolean(approvingAccountId || rejectingAccountId)} onClick={() => void rejectAccount(account)}>\n                                    {rejectingAccountId === account.id ? "Rejecting…" : "Reject Account"}\n                                  </button>\n                                )}`;
  const addButtons = section => {
    section=section.replaceAll('accountApprovalStatus(account) !== "Approved" && (','accountApprovalStatus(account) === "Pending approval" && (');
    // Insert after the approval action; the terminating conditions are present in both layouts.
    const approveRegex=/(\{isSuperAdmin && accountApprovalStatus\(account\) === "Pending approval" && \(\s*<button[\s\S]*?Approve Account"\}\s*<\/button>\s*\)\})/g;
    const matches=[...section.matchAll(approveRegex)];
    if(matches.length!==1) throw new Error(`Expected one Approve Account button per region, found ${matches.length}`);
    section=section.replace(approveRegex, '$1\n                                '+rejectedButton);
    section=section.replaceAll('accountApprovalStatus(account) === "Approved" ? "approved" : "pending"',
      'accountApprovalStatus(account) === "Approved" ? "approved" : accountApprovalStatus(account) === "Rejected" ? "rejected" : "pending"');
    return section;
  };
  jsx=inRegion(jsx,'function UserProfilesContent(', '// USER NOTIFICATIONS', section=>{
    section=replaceOnce(section,'  async function openProfileTransfer(',rejectAction+'  async function openProfileTransfer(','src/App.jsx UserProfiles');
    return addButtons(section);
  },'src/App.jsx');
  jsx=inRegion(jsx,'function Accounts() {','// FEEDBACK ANALYTICS',section=>{
    section=replaceOnce(section,'  const users =',rejectAction+'  const users =','src/App.jsx Accounts');
    return addButtons(section);
  },'src/App.jsx');
  // Student click-through points to the actual student Counseling route.
  const routeAnchor='user.role === "counselor" ? "/counseling-requests" : "/consultations"';
  if (jsx.includes(routeAnchor)) jsx=replaceOnce(jsx,routeAnchor,'user.role === "counselor" ? "/counseling-requests" : "/counseling"','src/App.jsx notification route');
}
files.set('src/App.jsx',jsx);
// Validate every edit before writing anything.
const modified=[];
for(const [file,updated] of files) {
  const original=originals.get(file);
  const serialized=original.includes('\r\n') ? updated.replace(/\n/g,'\r\n') : updated;
  if(serialized!==original) modified.push(file);
}
if(mode==='--check') {
  console.log(`Compatible. ${modified.length} file(s) would be updated: ${modified.join(', ') || '(already installed)'}`);
} else {
  for (const file of modified) {
    await copyFile(join(root,file),join(root,file+'.before-notify-reject.bak'));
    const original=originals.get(file);
    const serialized=original.includes('\r\n') ? files.get(file).replace(/\n/g,'\r\n') : files.get(file);
    await writeFile(join(root,file),serialized);
  }
  console.log(`Installed to ${modified.length} file(s): ${modified.join(', ') || '(already installed)'}`);
  console.log('Backups end with .before-notify-reject.bak. Do NOT commit backup files.');
}
