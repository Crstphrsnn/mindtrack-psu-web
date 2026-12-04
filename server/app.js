import { queueApprovalEmail } from './accountApprovalEmailV56.mjs';
import { replaceDemoCounselorV55 } from './demoCounselorReplacementV55.mjs';
import { captureWalkInSessionDocumentation } from './walkInSessionDocumentationV55.mjs';
import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { emailProvider, emailConfigured, sendConfiguredEmail, safeEmailFailure, publicActionUrl } from './emailDelivery.mjs';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { PRIVACY_NOTICE_VERSION } from '../src/utils/privacyConsent.js';
import { COLLEGE_OPTIONS, collegePrograms, canonicalCollegeName } from '../src/config/collegeRoster.js';
import { normalizeReferralNature, validateReferralReason } from '../src/utils/referralFields.mjs';
import { validateGenderIdentity } from '../src/utils/genderOptions.mjs';
import { idleTimeoutMinutes } from '../src/utils/idlePolicy.mjs';
import { presentDocumentForUser } from './adminAssessmentView.js';
import { pool, transaction, row, saveDoc } from './db.js';
import { listActiveAdminAccounts, profileIdentityIssue } from './accountApprovalV24.mjs';
import { queueRejectionEmail, releaseRejectedRegistration, REJECTION_REASON, REJECTION_NOTICE } from './accountRejectionV25.mjs';
import { applyCounselorTransfer } from './transferApproval.mjs';
import { persistTransferNotifications } from './transferNotificationsV35.mjs';
import { matchWalkInIdentity, normalizedWalkInNumber, safeWalkInPreview } from './walkInIdentity.mjs';
import { verifiedWalkInMatchV19, walkInIsActiveV19, studentWalkInPreviewV19 } from './walkInAutoLinkV19.mjs';
import { persistIncomingCounselorNotifications } from './incomingCounselorNotifications.js'; // MINDTRACK_INCOMING_COUNSELOR_NOTIFICATIONS_V1
import { persistStatusNotifications } from './statusNotifications.js';
// MINDTRACK_STATUS_NOTIFICATIONS_V1
import { permitted, requireAccess, approved, admin, COLLECTIONS } from './security.js';
import { buildReportAnalyticsV18 } from './reportAnalyticsV18.mjs';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
const isProduction = process.env.NODE_ENV === 'production';
const cookieName = isProduction ? '__Host-mindtrack' : 'mindtrack_session';
const hashToken = value => createHash('sha256').update(value).digest('hex');
const days = n => new Date(Date.now() + n * 86_400_000);
const idleMs = idleTimeoutMinutes(process.env.MINDTRACK_IDLE_MINUTES) * 60_000;
const hours = n => new Date(Date.now() + n * 3_600_000);
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false });
const toISO = d => d instanceof Date ? d.toISOString() : d;
const str = (s,max=300) => String(s ?? '').trim().slice(0,max);
const cleanEmail = s => str(s,254).toLowerCase();
const institution = e => /^[^\s@]+@psu\.edu\.ph$/i.test(e);
const studentEmail = e => /^\d{2}ln\d{4}_ms@psu\.edu\.ph$/i.test(e);
const selfRoles = new Set(['student','teaching','non_teaching','counselor']);
const sessionCookie = {
  httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/', maxAge: idleMs,
};
function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status; error.code = code; return error;
}
function originCheck(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const origin = req.get('origin');
  if (!origin) return next();

  const allowed = [
    process.env.APP_ORIGIN,
    process.env.PUBLIC_BASE_URL,
    `${req.protocol}://${req.get('host')}`,

    // Allow both local addresses during development only.
    ...(!isProduction
      ? [
          'http://localhost:5173',
          'http://127.0.0.1:5173'
        ]
      : [])
  ]
    .filter(Boolean)
    .map(x => x.replace(/\/$/, ''));

  if (!allowed.includes(origin)) {
    return next(
      httpError(403, 'csrf/origin', 'Unexpected request origin.')
    );
  }

  next();

}
app.use('/api', originCheck);

async function getAccountById(conn,id,lock = false) {
  const [[r] = []] = await conn.execute(`SELECT * FROM accounts WHERE id=?${lock ? ' FOR UPDATE' : ''}`, [id]);
  return r || null;
}
async function userView(conn, account) {
  const p = (await row(conn,'profiles',account.id))?.data || {};
  const priv = (await row(conn,'privateProfiles',account.id))?.data || {};
  return {
    id: account.id, name: p.name || '', email: account.email,
    email_confirmed_at: account.email_verified_at ? 'verified' : null,
    role: account.role, gender: p.gender || '', userNumber: p.userNumber || '',
    department: p.department || '', departmentId: p.departmentId || '', program: p.program || '',
    assignedCounselorId: p.assignedCounselorId || '', assignedCounselorName: p.assignedCounselorName || '',
    assignedCounselorDepartment: p.assignedCounselorDepartment || '',
    phoneNumber: priv.phoneNumber || '', address: priv.address || '',
    facebookAccount: priv.facebookAccount || '', contactPersonName: priv.contactPersonName || '',
    contactPersonPhone: priv.contactPersonPhone || '',
    approvalStatus: account.approval_status, disabled: Boolean(account.disabled),
  };
}
app.use('/api', async (req,res,next) => {
  try {
    const token = req.cookies?.[cookieName];
    if (!token) { req.user = null; return next(); }
    const [[record] = []] = await pool.execute(
      `SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at > NOW(3)`,
      [hashToken(token)]
    );
    req.user = record && approved(record) ? record : null;
    next();
  } catch (err) { next(err); }
});
const requireSession = (req,_res,next) => req.user ? next() : next(httpError(401,'auth/session-expired','Sign in to continue.'));
const requireAdmin = (req,_res,next) => admin(req.user) ? next() : next(httpError(403,'permission-denied','Super Admin access required.'));

function counselorCollegeAliases(value) {
  const normalized = canonicalCollegeName(String(value || '').trim()).toLowerCase();
  return normalized === 'college of tourism and hospitality management'
    ? ['college of tourism and hospitality management', 'college of hospitality and tourism management']
    : [normalized];
}

async function issueActionToken(conn,accountId,purpose) {
  const raw = randomBytes(32).toString('hex');
  // Keep still-valid links if a new delivery fails. Expired tokens are cleaned on issuance.
  await conn.execute('DELETE FROM auth_tokens WHERE account_id=? AND purpose=? AND expires_at <= NOW(3)', [accountId,purpose]);
  await conn.execute('INSERT INTO auth_tokens(token_hash,account_id,purpose,expires_at) VALUES(?,?,?,?)', [hashToken(raw),accountId,purpose,purpose === 'verify' ? days(1) : hours(1)]);
  return raw;
}
async function sendActionEmail(email, name, purpose, token) {
  try {
    const site=publicActionUrl();
    const url=purpose==='verify'?`${site}/confirm-email?oobCode=${encodeURIComponent(token)}`:`${site}/reset-password?oobCode=${encodeURIComponent(token)}`;
    if (!isProduction && emailProvider()==='none') {
      console.info(`DEVELOPMENT ${purpose.toUpperCase()} LINK for ${email}: ${url}`);
      return;
    }
    await sendConfiguredEmail({to:email,subject:purpose==='verify'?'Verify your MindTrack email':'Reset your MindTrack password',text:`Hello ${name || 'MindTrack user'},\n\nOpen the link below to ${purpose==='verify'?'verify your PSU email':'reset your password'}:\n${url}\n\nIf you did not request this message, ignore it.`});
  } catch(error) {
    console.error('MindTrack action-email delivery failed:',purpose,JSON.stringify(safeEmailFailure(error)));
    throw httpError(503,'mail/gmail-delivery-failed','Email could not be delivered. Please contact the administrator and try again later.');
  }
}


async function sendCounselingRequestEmail(email, urgencyLevel = 'Standard') {
  if (!email || !emailConfigured()) return;
  const urgent = String(urgencyLevel || '').trim().toLowerCase() === 'urgent';
  const site = publicActionUrl().replace(/\/$/,'');
  await sendConfiguredEmail({
    to: email,
    subject: urgent ? 'You have an urgent counseling request in MindTrack' : 'You have a new counseling request in MindTrack',
    text: `${urgent ? 'You have an urgent counseling request.' : 'You have a new counseling request.'}\n\nSign in to MindTrack to review the request and determine the appropriate priority and schedule:\n${site}/counseling-requests\n\nFor privacy, this email intentionally does not include the student's name, concern, or counseling details. Date and time are also omitted.`,
  });
}

function assessmentCooldownActive(lock) {
  if (!lock || lock.earlyReassessmentAllowed === true || lock.status === 'Eligible') return false;
  const status = String(lock.status || '').trim();
  if (!['Cooldown','Concluded','Completed'].includes(status)) return true;
  const explicit = Date.parse(lock.nextEligibleAt || '');
  const concluded = Date.parse(lock.concludedAt || lock.updatedAt || '');
  const next = Number.isFinite(explicit) ? explicit : Number.isFinite(concluded) ? concluded + 14 * 24 * 60 * 60 * 1000 : NaN;
  return !Number.isFinite(next) || Date.now() < next;
}

app.get('/api/health', async (_req,res,next) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, database: 'mysql' }); }
  catch (error) { next(error); }
});
app.post('/api/auth/register', authLimiter, async (req,res,next) => {
  try {
    const p = req.body || {};
    if (isProduction && !emailConfigured()) throw httpError(503,'mail/not-configured','Email delivery must be configured before registration.');
    if (isProduction) { try { publicActionUrl(); } catch { throw httpError(503,'mail/not-configured','Email link configuration is incomplete. Contact the administrator.'); } }
    const email = cleanEmail(p.email);
    if (!selfRoles.has(p.role)) throw httpError(400,'auth/invalid-role','Invalid registration role.');
    if (!institution(email) || p.role === 'student' && !studentEmail(email)) throw httpError(400,'auth/institutional-email-required','A valid PSU institutional email is required. Students must use the YYlnNNNN_ms@psu.edu.ph format.');
    if (!str(p.name,255) || !str(p.userNumber,60)) throw httpError(400,'auth/invalid-profile','Name and ID number are required.');
    let genderIdentity;
    try { genderIdentity = validateGenderIdentity(p.gender, p.genderSelfDescription); }
    catch (error) { throw httpError(400,'auth/invalid-gender',error.message); }
    if (['student','counselor'].includes(p.role) && !str(p.department,255)) throw httpError(400,'auth/college-required','Assigned college or office is required.');
    if (['student','counselor'].includes(p.role) && !COLLEGE_OPTIONS.includes(str(p.department,255))) throw httpError(400,'auth/college-invalid','Select a valid college / office from the MindTrack list.');
    if (p.role === 'student' && !collegePrograms(str(p.department,255)).includes(str(p.program,255))) throw httpError(400,'auth/program-required','Select a valid program for your college.');
    if (!/^09\d{9}$/.test(str(p.phoneNumber)) || !str(p.address,500) || p.role === 'student' && (!str(p.contactPersonName,255) || !/^09\d{9}$/.test(str(p.contactPersonPhone)) || p.contactPersonPhone === p.phoneNumber)) throw httpError(400,'auth/invalid-contact','Valid contact information is required.');
    if (!p.privacyConsent?.accepted || p.privacyConsent.version !== PRIVACY_NOTICE_VERSION) throw httpError(400,'auth/privacy-consent','You must accept the current Privacy Notice.');
    const password = String(p.password || '');
    if (Buffer.byteLength(password,'utf8') < 8 || Buffer.byteLength(password,'utf8') > 72) throw httpError(400,'auth/weak-password','Password must be 8 to 72 bytes.');
    // Resolve the counselor from the trusted DB, not the user's form fields.
    // Student registration may remain pending while the college has no active counselor.
    let studentCounselor = null;
    if (p.role === 'student') {
      const department = str(p.department,255);
      const aliases = counselorCollegeAliases(department);
      const [assignments] = await pool.execute(
        `SELECT counselor_id FROM counselor_assignments WHERE active_department IN (${aliases.map(() => '?').join(',')}) AND active=1 LIMIT 2`,
        aliases
      );
      if (assignments.length > 1) throw httpError(409,'auth/duplicate-counselor','Multiple active counselors are configured for this college.');
      if (assignments.length === 1) {
        const counselorId = assignments[0].counselor_id;
        const directory = await row(pool,'counselorDirectory',counselorId);
        if (!directory?.data?.active || canonicalCollegeName(directory.data.department) !== canonicalCollegeName(department) || !str(directory.data.name))
          throw httpError(409,'auth/counselor-directory-incomplete','The active counselor directory needs Super Admin review.');
        studentCounselor = { id:counselorId, name:str(directory.data.name,255), department };
      }
    }
    const id = randomUUID(), pwdHash = await bcrypt.hash(password, 12);
    const token = await transaction(async conn => {
      await releaseRejectedRegistration(conn,email,{row,saveDoc});
      await conn.execute('INSERT INTO accounts(id,email,password_hash,role) VALUES(?,?,?,?)',[id,email,pwdHash,p.role]);
      const now = new Date().toISOString();
      await saveDoc(conn,'profiles',id,{
        name: str(p.name,255),email,role:p.role,department:str(p.department,255),program:p.role === 'student' ? str(p.program,255):'',
        assignedCounselorId:p.role === 'student' ? studentCounselor?.id || '' : '',
        assignedCounselorName:p.role === 'student' ? studentCounselor?.name || '' : '',
        assignedCounselorDepartment:p.role === 'student' ? studentCounselor?.department || '' : '',
        userNumber:str(p.userNumber,60),gender:genderIdentity.gender,active:true,disabled:false,approvalStatus:'Pending approval',createdAt:now,updatedAt:now,
      });
      await saveDoc(conn,'privateProfiles',id,{
        phoneNumber:str(p.phoneNumber,20),address:str(p.address,500),facebookAccount:str(p.facebookAccount,300),
        contactPersonName:p.role === 'student' ? str(p.contactPersonName,255):'',
        contactPersonPhone:p.role === 'student' ? str(p.contactPersonPhone,20):'',
        genderSelfDescription:genderIdentity.detail,updatedAt:now,
      });
      await saveDoc(conn,'registrationPrivacyConsents',id,{noticeVersion:p.privacyConsent.version,source:'signup',acceptedAt:now});
      return issueActionToken(conn,id,'verify');
    });
    try {
      await sendActionEmail(email,p.name,'verify',token);
    } catch (deliveryError) {
      // Account was committed above. Keep it pending and offer resend once mail works.
      console.error('MindTrack verification delivery failed:', deliveryError?.code || deliveryError?.name || 'unknown');
      throw httpError(503,'mail/verification-delivery-failed',
        'Account created, but the verification email could not be delivered. Contact the administrator to restore email delivery, then use Resend verification instead of signing up again.');
    }
    res.status(201).json({ id, name: str(p.name,255), email, role: p.role });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return next(httpError(409,'auth/email-already-in-use','This institutional email is already registered.'));
    next(error);
  }
});
app.post('/api/auth/login',authLimiter, async(req,res,next) => {
  try {
    const email = cleanEmail(req.body?.email), password = String(req.body?.password || '');
    const [[account] = []] = await pool.execute('SELECT * FROM accounts WHERE email=?',[email]);
    if (!account || !await bcrypt.compare(password,account.password_hash)) throw httpError(401,'auth/invalid-credential','Incorrect email or password.');
    if (account.approval_status === 'Rejected') throw httpError(403,'auth/account-rejected',REJECTION_NOTICE);
    if (!account.email_verified_at) throw httpError(403,'auth/email-not-verified','Verify your PSU institutional email before logging in.');
    if (account.disabled) throw httpError(403,'auth/account-disabled','This MindTrack account has been disabled.');
    if (account.approval_status !== 'Approved') throw httpError(403,'auth/account-pending-approval','Your account is waiting for Super Admin approval.');
    const raw = randomBytes(32).toString('hex');
    await pool.execute('INSERT INTO sessions (token_hash,account_id,expires_at) VALUES(?,?,?)',[hashToken(raw), account.id, new Date(Date.now() + idleMs)]);
    res.cookie(cookieName,raw,sessionCookie);
    res.json({ user: await userView(pool,account) });
  } catch(err) { next(err); }
});
app.get('/api/auth/me', requireSession, async(req,res,next) => {
  try { res.json({ user: await userView(pool,req.user) }); }
  catch(err) { next(err); }
});
// Only deliberate user interaction in the browser extends a session.
// Passive API polling, background tabs, and hidden pages cannot extend the idle timeout.
app.post('/api/auth/activity', requireSession, async(req,res,next) => {
  try {
    const token = req.cookies?.[cookieName];
    const [updated] = await pool.execute(
      'UPDATE sessions SET expires_at=? WHERE token_hash=? AND expires_at>NOW(3)',
      [new Date(Date.now() + idleMs), hashToken(token)]
    );
    if (!updated.affectedRows) throw httpError(401,'auth/session-expired','Session expired after inactivity. Please log in again.');
    res.cookie(cookieName, token, sessionCookie);
    res.json({ ok: true, idleMinutes: idleMs / 60_000 });
  } catch (error) { next(error); }
});
app.post('/api/auth/logout', async(req,res,next) => {
  try {
    if(req.cookies?.[cookieName]) await pool.execute('DELETE FROM sessions WHERE token_hash=?',[hashToken(req.cookies[cookieName])]);
    res.clearCookie(cookieName,{ path:'/', secure:isProduction, sameSite:'lax' });
    res.json({ ok:true });
  } catch(err) { next(err); }
});
app.post('/api/auth/resend-verification',authLimiter,async(req,res,next)=>{
  try {
    const [[account] = []] = await pool.execute('SELECT * FROM accounts WHERE email=?',[cleanEmail(req.body?.email)]);
    if (!account || !await bcrypt.compare(String(req.body?.password || ''),account.password_hash)) throw httpError(401,'auth/invalid-credential','Incorrect email or password.');
    if (account.disabled || account.approval_status === 'Rejected') throw httpError(403,'auth/account-disabled','Contact the Guidance Office for assistance.');
    if (account.email_verified_at) return res.json({ status:'already-verified' });
    const token = await transaction(async conn => {
      const current=await getAccountById(conn,account.id,true);
      if (!current || current.disabled || current.approval_status === 'Rejected') throw httpError(403,'auth/account-disabled',REJECTION_NOTICE);
      return issueActionToken(conn,account.id,'verify');
    });
    await sendActionEmail(account.email,'','verify',token);
    res.json({ status:'sent' });
  } catch(err) { next(err); }
});
app.post('/api/auth/forgot-password',authLimiter,async(req,res,next)=>{
  try {
    const email = cleanEmail(req.body?.email);
    if (!institution(email)) throw httpError(400,'auth/institutional-email-required','Use your PSU institutional email.');
    const [[account] = []] = await pool.execute('SELECT * FROM accounts WHERE email=?',[email]);
    if (account && !account.disabled && account.approval_status !== 'Rejected') {
      const token = await transaction(async conn => {
        const current = await getAccountById(conn,account.id,true);
        if (!current || current.disabled || current.approval_status === 'Rejected') return null;
        return issueActionToken(conn,account.id,'reset');
      });
      if (token) await sendActionEmail(email,'','reset',token);
    }
    res.json({ status:'sent' }); // Prevent account enumeration.
  } catch(err) { next(err); }
});
async function validActionToken(token,purpose) {
  const [[record] = []] = await pool.execute('SELECT * FROM auth_tokens WHERE token_hash=? AND purpose=? AND used_at IS NULL AND expires_at > NOW(3)',[hashToken(String(token || '')),purpose]);
  return record || null;
}
app.post('/api/auth/verify-email',authLimiter,async(req,res,next)=>{
  try {
    const token = str(req.body?.code,500);
    const record = await validActionToken(token,'verify');
    if (!record) {
      const [[used] = []] = await pool.execute(`SELECT a.email_verified_at
        FROM auth_tokens t JOIN accounts a ON a.id=t.account_id
        WHERE t.token_hash=? AND t.purpose='verify' AND t.used_at IS NOT NULL AND t.expires_at > NOW(3)`,[hashToken(token)]);
      if (used?.email_verified_at) return res.json({ok:true});
      throw httpError(400,'auth/expired-action-code','Verification link is invalid or expired.');
    }
    await transaction(async conn => {
      const current=await getAccountById(conn,record.account_id,true);
      if (!current || current.disabled || current.approval_status === 'Rejected') throw httpError(400,'auth/expired-action-code','Verification link is invalid or expired.');
      const [changed] = await conn.execute('UPDATE auth_tokens SET used_at=NOW(3) WHERE token_hash=? AND used_at IS NULL AND expires_at > NOW(3)',[hashToken(token)]);
      if (changed.affectedRows === 1) await conn.execute('UPDATE accounts SET email_verified_at=COALESCE(email_verified_at,NOW(3)) WHERE id=?',[record.account_id]);
      // Concurrent duplicate confirmation is idempotent.
    });
    res.json({ ok:true });
  } catch(err) { next(err); }
});
app.get('/api/auth/reset-valid',authLimiter,async(req,res,next)=>{
  try { if (!await validActionToken(str(req.query.code,500),'reset')) throw httpError(400,'auth/expired-action-code','Reset link is invalid or expired.'); res.json({ valid:true }); }
  catch(err) { next(err); }
});
app.post('/api/auth/reset-password',authLimiter,async(req,res,next)=>{
  try {
    const password = String(req.body?.password || '');
    if (Buffer.byteLength(password,'utf8') < 8 || Buffer.byteLength(password,'utf8') > 72) throw httpError(400,'auth/weak-password','Password must be 8 to 72 bytes.');
    const token = str(req.body?.code,500), record = await validActionToken(token,'reset');
    if (!record) throw httpError(400,'auth/expired-action-code','Reset link is invalid or expired.');
    const passwordHash = await bcrypt.hash(password,12);
    await transaction(async conn => {
      await conn.execute('SELECT id FROM accounts WHERE id=? FOR UPDATE',[record.account_id]);
      const current=await getAccountById(conn,record.account_id);
      if (!current || current.disabled || current.approval_status === 'Rejected') throw httpError(400,'auth/expired-action-code','Reset link is invalid or expired.');
      const [changed] = await conn.execute('UPDATE auth_tokens SET used_at=NOW(3) WHERE token_hash=? AND used_at IS NULL AND expires_at > NOW(3)',[hashToken(token)]);
      if (changed.affectedRows !== 1) throw httpError(400,'auth/expired-action-code','Reset link already used.');
      await conn.execute('UPDATE accounts SET password_hash=? WHERE id=?',[passwordHash,record.account_id]);
      await conn.execute("UPDATE auth_tokens SET used_at=NOW(3) WHERE account_id=? AND purpose='reset' AND used_at IS NULL",[record.account_id]);
      await conn.execute('DELETE FROM sessions WHERE account_id=?',[record.account_id]);
    });
    res.json({ status:'updated' });
  } catch(err) { next(err); }
});
app.post('/api/auth/change-password',requireSession,authLimiter,async(req,res,next)=>{
  try {
    const password=String(req.body?.password || '');
    if(Buffer.byteLength(password,'utf8') < 8 || Buffer.byteLength(password,'utf8') > 72) throw httpError(400,'auth/weak-password','Password must be 8 to 72 bytes.');
    if (!await bcrypt.compare(String(req.body?.currentPassword || ''),req.user.password_hash)) throw httpError(403,'auth/requires-recent-login','Enter your current password to change it.');
    await pool.execute('UPDATE accounts SET password_hash=? WHERE id=?',[await bcrypt.hash(password,12),req.user.id]);
    res.json({ status:'updated' });
  } catch(err) { next(err); }
});
app.post('/api/me/profile',requireSession,async(req,res,next)=>{
  try {
    const change=req.body||{};
    const allow=['phoneNumber','address','facebookAccount','contactPersonName','contactPersonPhone'];
    if(Object.keys(change).some(k=>!allow.includes(k))) throw httpError(400,'profile/invalid-fields','Invalid profile fields.');
    if(!/^09\d{9}$/.test(str(change.phoneNumber)) || !str(change.address)) throw httpError(400,'profile/invalid-contact','Valid phone number and address required.');
    if(req.user.role==='student' && (!str(change.contactPersonName) || !/^09\d{9}$/.test(str(change.contactPersonPhone)) || change.contactPersonPhone===change.phoneNumber)) throw httpError(400,'profile/invalid-contact','A valid, different emergency contact is required.');
    await transaction(async conn => {
      const previous=await row(conn,'privateProfiles',req.user.id,true);
      await saveDoc(conn,'privateProfiles',req.user.id,{...previous?.data,...change,updatedAt:new Date().toISOString()},previous);
    });
    res.json({ user:await userView(pool,req.user) });
  } catch(err) { next(err); }
});

// V24: Admin lists only real authentication accounts with matching profiles.
app.get('/api/accounts/active',requireSession,requireAdmin,async(_req,res,next)=>{
  try { res.set('Cache-Control','no-store'); res.json(await listActiveAdminAccounts(pool)); }
  catch(error) { next(error); }
});

app.post('/api/accounts/:id/approve',requireSession,requireAdmin,async(req,res,next)=>{
  try {
    const id = str(req.params.id,128);
    const notificationStatus = await transaction(async conn => {
      const account = await getAccountById(conn,id,true);
      if (!account) throw httpError(404,'account/not-found','Account no longer exists. Refresh the user list.');
      if (account.role === 'super_admin') throw httpError(403,'account/admin-protected','A Super Admin account cannot be approved through this action.');
      if (account.approval_status !== 'Pending approval' || account.disabled) throw httpError(409,'account/not-pending','Only pending, enabled accounts can be approved.');
      if (!account.email_verified_at) throw httpError(409,'account/email-unverified','The applicant must verify their email before approval.');
      const prev = await row(conn,'profiles',id,true);
      if (!prev) throw httpError(404,'profile/not-found','Account profile not found. Contact the system administrator.');
      if (profileIdentityIssue(account,prev.data)) throw httpError(409,'account/profile-mismatch','Account and profile identity do not match. Contact the system administrator.');
      // Do not activate a counselor directory entry before email verification.
      if (account.role === 'counselor' && !account.email_verified_at)
        throw httpError(409,'counselor/email-not-verified','Verify the counselor PSU email before approval.');
      let nextProfile = { ...prev.data };
      const now=new Date().toISOString();
      if (account.role === 'student') {
        const department=str(prev.data.department,255);
        const aliases = counselorCollegeAliases(department);
        const [assignments] = await conn.execute(
          `SELECT counselor_id FROM counselor_assignments WHERE active_department IN (${aliases.map(() => '?').join(',')}) AND active=1 LIMIT 2 FOR UPDATE`,
          aliases
        );
        if (assignments.length !== 1)
          throw httpError(409,'student/counselor-unavailable','Approve one verified Guidance Counselor for this college before approving the student.');
        const counselorId=assignments[0].counselor_id;
        const directory=await row(conn,'counselorDirectory',counselorId);
        const counselorAccount=await getAccountById(conn,counselorId);
        if (!directory?.data?.active || canonicalCollegeName(directory.data.department) !== canonicalCollegeName(department) || !str(directory.data.name) ||
            !counselorAccount || counselorAccount.role !== 'counselor' ||
            counselorAccount.approval_status !== 'Approved' || !counselorAccount.email_verified_at || counselorAccount.disabled)
          throw httpError(409,'student/counselor-unavailable','Assigned counselor is not verified and approved yet.');
        nextProfile={...nextProfile,
          assignedCounselorId:counselorId,
          assignedCounselorName:str(directory.data.name,255),
          assignedCounselorDepartment:department};
        // Initialize the lock once, without resetting earlier assessments.
        const assessmentLock=await row(conn,'assessmentLocks',id,true);
        if (!assessmentLock)
          await saveDoc(conn,'assessmentLocks',id,{
            ownerId:id,status:'Eligible',latestAssessmentId:'',earlyReassessmentAllowed:false,
            createdAt:now,updatedAt:now
          },null);
      }
      if (account.role === 'counselor') {
        const department=str(prev.data.department,255);
        if (!department) throw httpError(400,'counselor/missing-office','Counselor must have an assigned college/office.');
        // DB-enforced uniqueness means two simultaneous approvals cannot activate competing counselors.
        const aliases = counselorCollegeAliases(department);
        const [conflicts] = await conn.execute(
          `SELECT counselor_id FROM counselor_assignments WHERE active_department IN (${aliases.map(() => '?').join(',')}) AND counselor_id<>? FOR UPDATE`,
          [...aliases, id]
        );
        if (conflicts.length > 1) throw httpError(409,'counselor/duplicate-office','Multiple counselor assignments require administrator reconciliation.');
        if (conflicts.length === 1) await replaceDemoCounselorV55(conn,{oldId:conflicts[0].counselor_id,account,profile:prev.data,actorId:req.user.id,confirmed:req.body?.replaceDemoCounselor===true,row,saveDoc,getAccountById});
        const [[assignment] = []] = await conn.execute('SELECT counselor_id FROM counselor_assignments WHERE counselor_id=? FOR UPDATE',[id]);
        if (assignment) await conn.execute('UPDATE counselor_assignments SET department=?,active_department=?,active=1 WHERE counselor_id=?',[department,department.toLowerCase(),id]);
        else await conn.execute('INSERT INTO counselor_assignments(counselor_id,department,active_department,active) VALUES(?,?,?,1)',[id,department,department.toLowerCase()]);
        const directory = await row(conn,'counselorDirectory',id,true);
        await saveDoc(conn,'counselorDirectory',id,{
          ...directory?.data,counselorId:id,name:prev.data.name,email:account.email,department,
          active:true,approvedBy:req.user.id,approvedAt:new Date().toISOString(),updatedAt:new Date().toISOString(),
        },directory);
      }
      await saveDoc(conn,'profiles',id,{...nextProfile,id:account.id,email:account.email,role:account.role,disabled:false,approvalStatus:'Approved',approvedBy:req.user.id,approvedAt:now,updatedAt:now},prev);
      await conn.execute("UPDATE accounts SET approval_status='Approved' WHERE id=?",[id]);
      if (account.role === 'student') {
        await reconcileStudentWalkInsV19(conn, id, {...nextProfile, email: account.email});
      }
      return queueApprovalEmail(conn,account,{row,saveDoc});
    });
    res.json({ ok:true,notificationStatus });
  } catch(error) { if (error.code === 'ER_DUP_ENTRY') return next(httpError(409,'counselor/duplicate-office','Another active counselor is already assigned to this college/office.')); next(error); }
});

// MINDTRACK_REJECT_APPROVAL_V1
app.post('/api/accounts/:id/reject', requireSession, requireAdmin, async (req,res,next) => {
  try {
    const id = str(req.params.id,128);
    const reason = str(req.body?.reason,500) || REJECTION_REASON;
    if (!id) throw httpError(400,'account/missing-id','Account ID required.');
    const notificationStatus = await transaction(async conn => {
      const [[account] = []] = await conn.execute('SELECT * FROM accounts WHERE id=? FOR UPDATE',[id]);
      if (!account) throw httpError(404,'account/not-found','Account no longer exists. Refresh the user list.');
      if (account.role === 'super_admin') throw httpError(403,'account/admin-protected','A Super Admin account cannot be rejected.');
      if (account.approval_status !== 'Pending approval' || account.disabled)
        throw httpError(409,'account/not-pending','Only pending, enabled accounts can be rejected.');
      const prev = await row(conn,'profiles',id,true);
      if (!prev) throw httpError(404,'profile/not-found','Account profile not found. Contact the system administrator.');
      if (profileIdentityIssue(account,prev.data)) throw httpError(409,'account/profile-mismatch','Account and profile identity do not match. Contact the system administrator.');
      const now = new Date().toISOString();
      // Rejected registrations are preserved for the audit trail, never deleted.
      await saveDoc(conn,'profiles',id,{...prev.data,id:account.id,email:account.email,role:account.role,approvalStatus:'Rejected',disabled:true,
        rejectionReason:reason,rejectedBy:req.user.id,rejectedAt:now,updatedAt:now},prev);
      await conn.execute("UPDATE accounts SET approval_status='Rejected', disabled=1 WHERE id=?",[id]);
      const persisted = await getAccountById(conn,id,true);
      if (persisted?.approval_status !== 'Rejected' || !persisted.disabled)
        throw httpError(409,'account/rejection-schema','Rejection status could not be stored. Contact the system administrator.');
      await conn.execute('DELETE FROM sessions WHERE account_id=?',[id]);
      await conn.execute('DELETE FROM auth_tokens WHERE account_id=?',[id]);
      return queueRejectionEmail(conn,account,saveDoc);
    });
    res.json({ok:true,status:'Rejected',notificationStatus});
  } catch (error) { next(error); }
});

const SERVER_TIMESTAMP = '__serverTimestamp';
function resolveValues(value) {
  if (Array.isArray(value)) return value.map(resolveValues);
  if (value && typeof value === 'object') {
    if (Object.keys(value).length===1 && value[SERVER_TIMESTAMP]===true) return new Date().toISOString();
    return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,resolveValues(item)]));
  }
  return value;
}
async function authDocAccess(conn,user,collection,id,action,before,after,lookup) {
  return permitted({ conn,user,collection,id,action,before,after,lookup });
}
const checkCollection = (c,id) => {
  if (!COLLECTIONS.has(c) || id && (!/^[A-Za-z0-9_:-]{1,128}$/.test(id))) throw httpError(400,'docs/invalid-path','Invalid data collection or document ID.');
};
app.get('/api/docs/get',async(req,res,next)=>{
  try {
    const collection=str(req.query.collection,80),id=str(req.query.id,128);
    checkCollection(collection,id);
    if (!id) throw httpError(400,'docs/missing-id','Document ID required.');
    const found=await row(pool,collection,id);
    const lookup=(c,i)=>row(pool,c,i);
    // Existence of inaccessible records must not be disclosed.
    if (found) requireAccess(await authDocAccess(pool,req.user,collection,id,'read',found.data,null,lookup));
    else if (!req.user && collection !== 'counselorDirectory') throw httpError(401,'auth/session-expired','Sign in to continue.');
    res.json(found ? { ...found, data: presentDocumentForUser(req.user, collection, found.data) } : { id, data:null, version:null });
  } catch(err) { next(err); }
});
// MINDTRACK_REPORTS_ANALYTICS_V18: authenticated server-side aggregate reports.
// No individual case records, answers, free-text notes, or PII are returned.
app.get('/api/reports/analytics', requireSession, async (req, res, next) => {
  try {
    if (!approved(req.user) || !['counselor', 'super_admin'].includes(req.user.role))
      throw httpError(403, 'reports/forbidden', 'Reports are available only to Guidance Counselors and Super Admin.');

    const names = ['assessments', 'consultations', 'referrals', 'transferRequests', 'individualInventory'];
    const lookup = (collection, id) => row(pool, collection, id);
    const profileCache = new Map();
    const userProfile = async id => {
      if (!id) return {};
      if (!profileCache.has(id)) profileCache.set(id, (await row(pool, 'profiles', id))?.data || {});
      return profileCache.get(id);
    };
    const readAuthorized = async collection => {
      const [rows] = await pool.execute('SELECT id,data FROM documents WHERE collection=? LIMIT 10000', [collection]);
      const included = [];
      for (const raw of rows) {
        const data = typeof raw.data === 'string' ? JSON.parse(raw.data) : raw.data;
        if (!data || typeof data !== 'object') continue;
        if (req.user.role === 'counselor') {
          const allowed = await authDocAccess(pool, req.user, collection, raw.id, 'read', data, null, lookup);
          if (!allowed) continue;
          // Historical transferred-out cases remain readable in the case history,
          // but never inflate a former counselor's *current* analytics.
          if (['assessments', 'consultations'].includes(collection)) {
            if (!data.ownerId || (await userProfile(data.ownerId)).assignedCounselorId !== req.user.id) continue;
          }
        }
        // Pass only required report fields. Never pass free-text clinical data.
        included.push({
          ownerId: data.ownerId || '',
          status: data.status || '', priority: data.priority || '', severity: data.severity || '',
          role: data.role || '', department: data.department || '', college: data.college || '',
          program: data.program || '', sex: data.sex || '', gender: data.gender || '',
          urgency: data.urgency || '',
          createdAt: data.createdAt || null, submittedAt: data.submittedAt || null,
          yearLevel: data.slip?.yearLevel || data.yearLevel || '',
          age: data.slip?.age ?? data.age ?? null,
        });
      }
      return included;
    };
    const [assessments, consultations, referrals, transfers, inventory] = await Promise.all(names.map(readAuthorized));
    for (const record of [...assessments, ...consultations]) await userProfile(record.ownerId);
    const profilesById = Object.fromEntries([...profileCache.entries()].map(([id, profile]) => [id, {
      role: profile.role || '', department: profile.department || '', program: profile.program || '',
      gender: profile.gender || '', sex: profile.sex || '', assignedCounselorId: profile.assignedCounselorId || '',
    }]));
    const report = buildReportAnalyticsV18({ assessments, consultations, referrals, transfers, inventory, profilesById });
    res.set('Cache-Control', 'no-store, private');
    res.json({ report });
  } catch (err) { next(err); }
});
// END MINDTRACK_REPORTS_ANALYTICS_V18

app.post('/api/docs/query',async(req,res,next)=>{
  try {
    const { collection, clauses=[] } = req.body || {};
    checkCollection(collection);
    if (!Array.isArray(clauses) || clauses.length>12) throw httpError(400,'docs/invalid-query','Invalid query.');
    if (!req.user && collection !== 'counselorDirectory') throw httpError(401,'auth/session-expired','Sign in to continue.');
    const [found]=await pool.execute('SELECT id,data,version FROM documents WHERE collection=? LIMIT 10000',[collection]);
    const lookup=(c,i)=>row(pool,c,i);
    const allowed=[];
    for (const r of found) {
      const data=typeof r.data==='string'?JSON.parse(r.data):r.data;
      if(await authDocAccess(pool,req.user,collection,r.id,'read',data,null,lookup)) allowed.push({id:r.id,data:presentDocumentForUser(req.user,collection,data),version:Number(r.version)});
    }
    const comparisons=clauses.filter(x=>x.type==='where');
    if(comparisons.some(x=>!['==','!=','<','<=','>','>='].includes(x.op)|| !/^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(x.field))) throw httpError(400,'docs/invalid-query','Invalid query condition.');
    const filtered=allowed.filter(({data})=>comparisons.every(({field,op,value})=>{
      const v=data[field];
      if(op==='==') return v===value;
      if(op==='!=') return v!==value;
      if(op==='<') return v<value;
      if(op==='<=') return v<=value;
      if(op==='>') return v>value;
      return v>=value;
    }));
    const sorting=clauses.filter(x=>x.type==='orderBy');
    for(const o of sorting.reverse()) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,60}$/.test(o.field)) throw httpError(400,'docs/invalid-query','Invalid order field.');
      const factor=o.direction==='desc'?-1:1;
      filtered.sort((a,b)=>factor*String(a.data[o.field]||'').localeCompare(String(b.data[o.field]||'')));
    }
    res.json({rows:filtered});
  } catch(err) { next(err); }
});
// Safely connect a counselor's earlier manual walk-in case to a verified registered
// student. The resulting linked history is presented inside online Counseling Requests.
async function verifiedCounselingOwner(conn, counselor, studentId, consultationId = '') {
  if (counselor?.role !== 'counselor' || !approved(counselor))
    throw httpError(403,'walkin/counselor-only','Only approved counselors may link walk-in visits.');
  const profile = (await row(conn,'profiles',studentId))?.data;
  const account = await getAccountById(conn,studentId);
  if (!profile || profile.role !== 'student' || !account || account.role !== 'student' ||
      !account.email_verified_at || account.disabled || account.approval_status !== 'Approved' ||
      profile.assignedCounselorId !== counselor.id)
    throw httpError(403,'walkin/not-assigned','Only the currently assigned counselor may link this student.');
  if (consultationId) {
    const consultation = (await row(conn,'consultations',consultationId))?.data;
    if (!consultation || consultation.ownerId !== studentId || consultation.assignedCounselorId !== counselor.id)
      throw httpError(403,'walkin/consultation-denied','The selected consultation is not assigned to you.');
  }
  return {...profile,email:account.email};
}
async function uniqueNumberOrEmail(conn, record, profile) {
  const matchBy = matchWalkInIdentity(record,profile);
  if (!matchBy) return '';
  // Student-number-only matching is unsafe if a second account reuses the number.
  if (matchBy === 'student number') {
    const [numberRows] = await conn.execute(
      "SELECT data FROM documents WHERE collection='profiles' AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.role'))='student' LIMIT 10001"
    );
    if (numberRows.length > 10000) return ''; // Too many rows to verify uniqueness safely.
    const normalized = normalizedWalkInNumber(record.studentNumber);
    let matches=0;
    for (const item of numberRows) {
      const value=typeof item.data === 'string' ? JSON.parse(item.data) : item.data;
      if (normalizedWalkInNumber(value?.userNumber)===normalized) matches++;
      if (matches > 1) return '';
    }
  }
  return matchBy;
}
// MINDTRACK_COMBINED_V19_AUTO_WALKIN_LINK
// Idempotent: repairs legacy unlinked records on student approval and the student's
// next authorized request. Writes only studentId/link audit fields, never clinical notes.
async function reconcileStudentWalkInsV19(conn, studentId, suppliedProfile = null) {
  const account = await getAccountById(conn, studentId);
  if (!account || account.role !== 'student' || !account.email_verified_at ||
      account.approval_status !== 'Approved' || account.disabled) return [];
  const profile = suppliedProfile || (await row(conn,'profiles',studentId))?.data;
  if (!profile || profile.role !== 'student') return [];
  const student = {...profile, email: account.email};
  const [profileRows] = await conn.execute(
    "SELECT d.data FROM documents d JOIN accounts a ON a.id=d.id WHERE d.collection='profiles' AND a.role='student' AND a.approval_status <> 'Rejected' AND a.disabled=0 LIMIT 10001"
  );
  const numberCounts = new Map();
  const tooManyProfiles = profileRows.length > 10000;
  if (!tooManyProfiles) for (const entry of profileRows) {
    const data = typeof entry.data === 'string' ? JSON.parse(entry.data) : entry.data;
    if (data?.role !== 'student') continue;
    const number = normalizedWalkInNumber(data.userNumber);
    if (number) numberCounts.set(number, (numberCounts.get(number)||0)+1);
  }
  const duplicateNumbers = new Set([...numberCounts].filter(([,count])=>count>1).map(([key])=>key));
  const [allRecords] = await conn.execute(
    "SELECT id,data FROM documents WHERE collection='individualInventory' ORDER BY id LIMIT 10000"
  );
  const linked=[];
  for (const record of allRecords) {
    const data = typeof record.data === 'string' ? JSON.parse(record.data) : record.data;
    if (data.studentId === studentId) { linked.push({id:record.id,...data}); continue; }
    if (data.studentId) continue;
    const mode = matchWalkInIdentity(data,student);
    if (!mode || (tooManyProfiles && mode === 'student number') ||
        !verifiedWalkInMatchV19(data,student,duplicateNumbers)) continue;
    const old = await row(conn,'individualInventory',record.id,true);
    if (!old || old.data.studentId) {
      if (old?.data?.studentId === studentId) linked.push({id:record.id,...old.data});
      continue;
    }
    if ((tooManyProfiles && matchWalkInIdentity(old.data,student) === 'student number') || !verifiedWalkInMatchV19(old.data,student,duplicateNumbers)) continue;
    const now = new Date().toISOString();
    const next = {...old.data,studentId,linkedAt:now,linkedById:'system:auto-v19',updatedAt:now};
    await saveDoc(conn,'individualInventory',record.id,next,old);
    linked.push({id:record.id,...next});
  }
  return linked;
}
app.post('/api/student/walkin/sync', requireSession, async(req,res,next)=>{
  try {
    if (req.user.role !== 'student' || !approved(req.user))
      throw httpError(403,'walkin/student-only','Approved students only.');
    const linked = await transaction(conn => reconcileStudentWalkInsV19(conn, req.user.id));
    res.set('Cache-Control','no-store');
    res.json({records:linked.map(record=>studentWalkInPreviewV19(record,record.id)),
      hasActive:linked.some(walkInIsActiveV19)});
  } catch(error) { next(error); }
});
app.get('/api/walkin/links',requireSession,async(req,res,next)=>{
  try {
    const studentId = str(req.query.studentId,128), consultationId = str(req.query.consultationId,128);
    if (!studentId || !consultationId) throw httpError(400,'walkin/missing-reference','Student and consultation are required.');
    const profile=await verifiedCounselingOwner(pool,req.user,studentId,consultationId);
    const [records] = await pool.execute("SELECT id,data FROM documents WHERE collection='individualInventory' LIMIT 10000");
    const linked=[],candidates=[];
    for (const item of records) {
      const info=typeof item.data==='string' ? JSON.parse(item.data) : item.data;
      if (info.studentId===studentId) linked.push(safeWalkInPreview(info,item.id));
      else if (!info.studentId && (info.assignedCounselorId || info.createdById)===req.user.id) {
        const matchBy=await uniqueNumberOrEmail(pool,info,profile);
        if (matchBy) candidates.push(safeWalkInPreview(info,item.id,matchBy));
      }
    }
    // Only current assigned counselor receives previews; never private notes.
    res.set('Cache-Control','no-store');
    res.json({linked,candidates});
  } catch(err) { next(err); }
});
app.post('/api/walkin/link',requireSession,async(req,res,next)=>{
  try {
    const studentId=str(req.body?.studentId,128),consultationId=str(req.body?.consultationId,128),
      inventoryId=str(req.body?.inventoryId,128);
    if (!studentId || !consultationId || !inventoryId || !/^[A-Za-z0-9_:-]{1,128}$/.test(inventoryId))
      throw httpError(400,'walkin/invalid-reference','Valid student, consultation and walk-in IDs are required.');
    const result=await transaction(async conn=>{
      const profile=await verifiedCounselingOwner(conn,req.user,studentId,consultationId);
      const found=await row(conn,'individualInventory',inventoryId,true);
      if (!found || (found.data.assignedCounselorId || found.data.createdById)!==req.user.id)
        throw httpError(404,'walkin/not-found','Walk-in entry is unavailable to link.');
      if (found.data.studentId) {
        if (found.data.studentId===studentId) return {alreadyLinked:true};
        throw httpError(409,'walkin/already-linked','This walk-in entry belongs to another student.');
      }
      if (!await uniqueNumberOrEmail(conn,found.data,profile))
        throw httpError(409,'walkin/identity-mismatch','Student number/email must match exactly and unambiguously.');
      // Immutable studentId is assigned only here, never by generic document updates.
      await saveDoc(conn,'individualInventory',inventoryId,{...found.data,studentId,
        linkedById:req.user.id, linkedAt:new Date().toISOString(),updatedAt:new Date().toISOString()},found);
      return {alreadyLinked:false};
    });
    res.json({ok:true,...result});
  } catch(err) { next(err); }
});
// Counselor approval and repair run wholly on the server in a single SQL transaction.
// This endpoint also reconciles legacy Approved transfers made by earlier versions.
app.post('/api/transfers/apply',requireSession,async(req,res,next)=>{
  try {
    const transferId = str(req.body?.transferId,128);
    const result = await transaction(conn => applyCounselorTransfer(conn, {
      transferId, actor:req.user, row, saveDoc,
    }));
    res.json(result);
  } catch(error) {
    if (error.code === 'ER_DUP_ENTRY' || error.code === 'ER_LOCK_DEADLOCK')
      return next(httpError(409,'transfer/conflict','A transfer or booking changed. Please retry.'));
    next(error);
  }
});

app.post('/api/docs/commit',requireSession,async(req,res,next)=>{
  try {
    const { operations, reads=[] }=req.body||{};
    if(!Array.isArray(operations)||operations.length<1||operations.length>60||!Array.isArray(reads)||reads.length>80) throw httpError(400,'docs/invalid-batch','Invalid document batch.');
    const counselingEmailAlerts = [];
    await transaction(async conn=>{
      const actor=await getAccountById(conn,req.user.id,true);
      if (!approved(actor)) throw httpError(401,'auth/session-expired','Sign in to continue.');
      const beforeMap=new Map(), afterMap=new Map(), allDocs=new Set();
      for (const entry of [...reads,...operations]) {
        checkCollection(entry.collection,entry.id);
        if(!entry.id) throw httpError(400,'docs/missing-id','Document ID is required.');
        allDocs.add(`${entry.collection}/${entry.id}`);
      }
      const sorted=[...allDocs].sort();
      for (const key of sorted) {
        const slash=key.indexOf('/');
        const c=key.slice(0,slash),id=key.slice(slash+1);
        const previous=await row(conn,c,id,true);
        beforeMap.set(key,previous);
        afterMap.set(key,previous?.data || null);
      }
      for (const read of reads) {
        const old=beforeMap.get(`${read.collection}/${read.id}`);
        if ((old?.version ?? null) !== (read.version ?? null)) throw httpError(409,'transaction/conflict','Record changed; please retry.');
      }
      for (const op of operations) {
        if (!['set','update','delete'].includes(op.type)) throw httpError(400,'docs/invalid-operation','Invalid write operation.');
        const key=`${op.collection}/${op.id}`;
        const previous=afterMap.get(key);
        if(op.type==='update' && !previous) throw httpError(404,'docs/not-found','Record no longer exists.');
        if(op.type==='delete') afterMap.set(key,null);
        else {
          if(!op.data || typeof op.data !== 'object' || Array.isArray(op.data)) throw httpError(400,'docs/invalid-data','Invalid document data.');
          afterMap.set(key,op.type==='set' && !op.merge ? resolveValues(op.data) : {...(previous||{}),...resolveValues(op.data)});
        }
      }
      const lookup=async(c,id)=>{
        const key=`${c}/${id}`;
        if(afterMap.has(key)) return {id, data:afterMap.get(key)};
        return row(conn,c,id);
      };
      for(const op of operations) {
        const key=`${op.collection}/${op.id}`;
        const before=beforeMap.get(key)?.data||null;
        const after=afterMap.get(key);
        const action=after===null?'delete':before===null?'create':'update';
        requireAccess(await authDocAccess(conn,req.user,op.collection,op.id,action,before,after,lookup));
        if (op.collection==='assessments' && action==='create' && req.user.role==='student') {
          const lockKey=`assessmentLocks/${req.user.id}`;
          const previousLock=beforeMap.get(lockKey)?.data || null;
          const currentLock=afterMap.get(lockKey);
          const lockWrite=operations.some(other=>other.collection==='assessmentLocks' && other.id===req.user.id);
          requireAccess(lockWrite && currentLock?.status==='Active' && currentLock?.latestAssessmentId===op.id,'Assessment submissions must update the assessment availability lock atomically.');
          requireAccess(!assessmentCooldownActive(previousLock),'A new psychological assessment is not available until the 14-day cooldown ends.');
        }
        if (op.collection==='consultations' && (action==='create' || action==='update')) {
          const previousCounselorId=String(before?.assignedCounselorId || '');
          const currentCounselorId=String(after?.assignedCounselorId || '');
          const shouldNotify=action==='create' || (currentCounselorId && currentCounselorId !== previousCounselorId);
          if (shouldNotify) {
            const counselorAccount=await getAccountById(conn,currentCounselorId);
            if(counselorAccount?.role==='counselor' && counselorAccount.email) {
              counselingEmailAlerts.push({ email:counselorAccount.email, urgencyLevel:after.urgencyLevel || 'Standard' });
            }
          }
        }
        if (op.collection === 'consultations' && action === 'create' && req.user.role === 'student') {
          const walkIns = await reconcileStudentWalkInsV19(conn, req.user.id);
          if (walkIns.some(walkInIsActiveV19))
            throw httpError(409,'walkin/active-case','You have an active linked walk-in counseling record. You may request another session only after it is Terminated.');
        }
        if (op.collection === 'referrals' && action === 'create') {
          try {
            const nature = normalizeReferralNature(after.natureOfProblemCategory, after.natureOfProblemOther);
            validateReferralReason(after.reason);
            if (after.slip?.natureOfProblem !== nature.display || after.slip?.reasonForReferral !== after.reason.trim()) {
              throw new Error('Referral slip fields do not match the selected nature and reason.');
            }
          } catch (error) { throw httpError(400, 'referral/invalid-fields', error.message); }
        }
        if(op.collection==='profiles' && after?.role!==before?.role) throw httpError(403,'permission-denied','Account roles cannot be changed in the browser.');
      }
      for(const key of sorted) {
        if(!operations.some(op=>`${op.collection}/${op.id}`===key)) continue;
        const slash=key.indexOf('/');
        const c=key.slice(0,slash),id=key.slice(slash+1);
        const old=beforeMap.get(key),value=afterMap.get(key);
        if(value===null) await conn.execute('DELETE FROM documents WHERE collection=? AND id=?',[c,id]);
        else {
          if (c==='individualInventory') value.sessionDocumentation=captureWalkInSessionDocumentation(old?.data,value,req.user.id);
          await saveDoc(conn,c,id,value,old);
        }
        if(c==='profiles') {
          if(value===null) {
            await conn.execute('DELETE FROM accounts WHERE id=?',[id]);
          } else {
            await conn.execute('UPDATE accounts SET disabled=? WHERE id=?',[value.disabled?1:0,id]);
          }
        }
        if(c==='counselorDirectory') {
          const account=await getAccountById(conn,id);
          if(value !== null && (!account || account.role!=='counselor' || account.approval_status!=='Approved')) throw httpError(400,'directory/invalid-counselor','Only approved counselor accounts may be activated.');
          if(value===null) await conn.execute('DELETE FROM counselor_assignments WHERE counselor_id=?',[id]);
          else {
            const department=str(value.department,255);
            // Legacy and renamed Tourism/Hospitality titles represent one college.
            // Refuse to activate a second counselor under the other spelling.
            if (value.active) {
              const canonical = canonicalCollegeName(department);
              const aliases = canonical === 'College of Tourism and Hospitality Management'
                ? ['college of tourism and hospitality management', 'college of hospitality and tourism management']
                : [department.toLowerCase()];
              const [existingCounselors] = await conn.execute(
                `SELECT counselor_id FROM counselor_assignments WHERE active=1 AND LOWER(department) IN (${aliases.map(() => '?').join(',')}) AND counselor_id<>? LIMIT 1`,
                [...aliases, id]
              );
              if (existingCounselors.length) throw httpError(409,'counselor/duplicate-office',
                'Another active Guidance Counselor is already assigned to this college.');
            }
            const activeDepartment=value.active?department.toLowerCase():null;
            const [[previousAssignment] = []]=await conn.execute('SELECT counselor_id FROM counselor_assignments WHERE counselor_id=? FOR UPDATE',[id]);
            if(previousAssignment) await conn.execute('UPDATE counselor_assignments SET department=?,active_department=?,active=? WHERE counselor_id=?',[department,activeDepartment,value.active?1:0,id]);
            else await conn.execute('INSERT INTO counselor_assignments(counselor_id,department,active_department,active) VALUES(?,?,?,?)',[id,department,activeDepartment,value.active?1:0]);
          }
        }
      }
      // Server-owned status notifications, committed atomically with the status update.
      await persistStatusNotifications(conn,req.user,beforeMap,afterMap,sorted);
      await persistIncomingCounselorNotifications(conn,req.user,beforeMap,afterMap,sorted);
      await persistTransferNotifications(conn,req.user,beforeMap,afterMap,sorted.filter(key => operations.some(op => `${op.collection}/${op.id}` === key)),{row,saveDoc});
    });
    for (const alert of counselingEmailAlerts) {
      try {
        await sendCounselingRequestEmail(alert.email, alert.urgencyLevel);
      } catch (mailError) {
        console.error('Counseling notification email failed:',JSON.stringify(safeEmailFailure(mailError)));
      }
    }
    res.json({ ok:true });
  } catch(error) {
    if(error.code==='ER_DUP_ENTRY') return next(httpError(409,'transaction/conflict','Record already exists or a counselor is already active in that office.'));
    next(error);
  }
});

const __dirname=dirname(fileURLToPath(import.meta.url));
const dist=join(__dirname,'../dist');
if(existsSync(dist)) {
  app.use(express.static(dist,{ maxAge:'1h', index:false }));
  app.get(/^\/(?!api\/).*/,(_req,res)=>res.sendFile(join(dist,'index.html')));
}
app.use((error,req,res,_next)=>{
  // Operational mail 503 responses contain vetted user-facing messages, not raw SMTP exceptions.
  const safeMailError = error.status === 503 &&
    ['mail/not-configured','mail/verification-delivery-failed','mail/gmail-delivery-failed'].includes(error.code);
  if(error.status && (error.status<500 || safeMailError))
    return res.status(error.status).json({error:error.message,code:error.code});
  console.error('API error:',error);
  res.status(500).json({error:'Server error. Please try again.',code:'server/error'});
});
export { app };
