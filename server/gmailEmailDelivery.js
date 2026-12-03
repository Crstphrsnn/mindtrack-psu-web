// Server-only Gmail HTTPS delivery. Never log raw provider responses or credentials.
const GMAIL_FIELDS = ['GMAIL_CLIENT_ID','GMAIL_CLIENT_SECRET','GMAIL_REFRESH_TOKEN','GMAIL_SENDER_EMAIL'];
const field = (env,key) => String(env[key] || '').trim();
export const gmailConfigured = (env = process.env) => GMAIL_FIELDS.every(key => field(env,key));
export const gmailAttempted = (env = process.env) => GMAIL_FIELDS.some(key => field(env,key));
const SAFE_CODES = new Set(['invalid_grant','invalid_client','invalid_scope','unauthorized_client','access_denied','UNAUTHENTICATED','PERMISSION_DENIED','RESOURCE_EXHAUSTED','INVALID_ARGUMENT','FAILED_PRECONDITION','UNAVAILABLE','rateLimitExceeded','userRateLimitExceeded','dailyLimitExceeded','insufficientPermissions','accessNotConfigured','forbidden']);
export class GmailDeliveryError extends Error {
  constructor(reason, status = null, stage = 'gmail-config', providerCode = null) {
    super('Gmail email delivery failed');
    this.name = 'GmailDeliveryError'; this.reason = reason; this.status = status;
    this.stage = stage; this.providerCode = providerCode;
  }
}
async function postJson(url, options, fetchImpl, stage) {
  let response;
  try { response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(15000) }); }
  catch { throw new GmailDeliveryError('network-or-timeout', null, stage); }
  if (!response?.ok) {
    let data = {};
    try { data = await response.json(); } catch {}
    const candidates = [data?.error?.errors?.[0]?.reason, data?.error?.status, data?.error];
    const code = candidates.find(value => SAFE_CODES.has(value)) || null;
    throw new GmailDeliveryError('provider-rejected', response?.status || null, stage, code);
  }
  try { return await response.json(); }
  catch { throw new GmailDeliveryError('invalid-provider-response', response.status, stage); }
}
// Cache only for the real process environment and native fetch; injected tests are isolated.
let cached = null, pending = null;
async function accessToken(env,fetchImpl) {
  const cacheable = env === process.env && fetchImpl === fetch;
  const key = GMAIL_FIELDS.map(k=>field(env,k)).join('\0');
  if (cacheable && cached?.key === key && cached.until > Date.now()) return cached.token;
  if (cacheable && pending?.key === key) return pending.promise;
  const request = (async()=> {
    const body = new URLSearchParams({client_id:field(env,'GMAIL_CLIENT_ID'),client_secret:field(env,'GMAIL_CLIENT_SECRET'),refresh_token:field(env,'GMAIL_REFRESH_TOKEN'),grant_type:'refresh_token'});
    const result = await postJson('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body},fetchImpl,'google-oauth');
    if (!result?.access_token || typeof result.access_token !== 'string') throw new GmailDeliveryError('missing-access-token',null,'google-oauth');
    const seconds = Number(result.expires_in);
    if (cacheable && Number.isFinite(seconds) && seconds > 60) cached = {key,token:result.access_token,until:Date.now()+(seconds-60)*1000};
    return result.access_token;
  })();
  if (cacheable) pending={key,promise:request};
  try { return await request; } finally { if (pending?.promise===request) pending=null; }
}
export async function sendGmailEmail({to,subject,text,env=process.env,fetchImpl=fetch}) {
  if (!gmailConfigured(env)) throw new GmailDeliveryError('not-configured');
  const validAddress = value => typeof value==='string' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
  const sender=field(env,'GMAIL_SENDER_EMAIL');
  if (!validAddress(sender)||!validAddress(to)||typeof subject!=='string'||/[\r\n]/.test(subject)) throw new GmailDeliveryError('invalid-mail-header');
  const base64Body=Buffer.from(String(text||''),'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';
  const mime=[`From: MindTrack <${sender}>`,`To: ${to}`,`Subject: ${subject}`,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',base64Body].join('\r\n');
  const token=await accessToken(env,fetchImpl);
  const send = token=>postJson('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({raw:Buffer.from(mime,'utf8').toString('base64url')})},fetchImpl,'gmail-send');
  let result;
  try { result=await send(token); }
  catch (error) {
    // Only retry an explicit authentication rejection, not a timeout/ambiguous delivery.
    if (error.status!==401) throw error;
    if (cached?.token===token) cached=null;
    result=await send(await accessToken(env,fetchImpl));
  }
  if (!result?.id) throw new GmailDeliveryError('invalid-provider-response',null,'gmail-send');
  return true;
}
