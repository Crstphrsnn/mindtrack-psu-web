import { gmailAttempted,gmailConfigured,sendGmailEmail } from './gmailEmailDelivery.js';
const value=(env,k)=>String(env[k]||'').trim();
export function emailProvider(env=process.env) {
  return value(env,'EMAIL_PROVIDER').toLowerCase() || (gmailAttempted(env)?'gmail':value(env,'SMTP_HOST')?'smtp':'none');
}
export function emailConfigured(env=process.env) {
  switch(emailProvider(env)) {
    case 'gmail': return gmailConfigured(env);
    case 'brevo': return Boolean(value(env,'BREVO_API_KEY')&&value(env,'BREVO_SENDER_EMAIL'));
    case 'smtp': return Boolean(value(env,'SMTP_HOST'));
    default:return false;
  }
}
const SAFE = new Set(['invalid_grant','invalid_client','invalid_scope','unauthorized_client','access_denied','UNAUTHENTICATED','PERMISSION_DENIED','RESOURCE_EXHAUSTED','INVALID_ARGUMENT','FAILED_PRECONDITION','UNAVAILABLE','rateLimitExceeded','userRateLimitExceeded','dailyLimitExceeded','insufficientPermissions','accessNotConfigured','forbidden','unauthorized','permission_denied','invalid_parameter','not_enough_credits']);
export class EmailDeliveryError extends Error {
  constructor(reason,stage,status=null,providerCode=null) {super('Email delivery failed');Object.assign(this,{name:'EmailDeliveryError',reason,stage,status,providerCode});}
}
export function safeEmailFailure(error) {
  return {stage:['gmail-config','google-oauth','gmail-send','brevo-send','smtp-send','email-config','public-url'].includes(error?.stage)?error.stage:'unknown',reason:['not-configured','invalid-mail-header','provider-rejected','network-or-timeout','invalid-provider-response','missing-access-token','invalid-public-url'].includes(error?.reason)?error.reason:'unknown',status:Number.isInteger(error?.status)?error.status:null,providerCode:SAFE.has(error?.providerCode)?error.providerCode:null};
}
export function publicActionUrl(env=process.env) {
  const raw=value(env,'PUBLIC_BASE_URL') || (env.NODE_ENV==='production'?'':'http://localhost:5173');
  let u; try { u=new URL(raw); } catch {throw new EmailDeliveryError('invalid-public-url','public-url');}
  if (!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/'|| (env.NODE_ENV==='production'&&(u.protocol!=='https:'||/^(localhost|127\.|\[::1\])/.test(u.hostname)))) throw new EmailDeliveryError('invalid-public-url','public-url');
  return u.origin;
}
export async function sendConfiguredEmail({to,subject,text,env=process.env,fetchImpl=fetch}) {
  const provider=emailProvider(env);
  if (!emailConfigured(env)) throw new EmailDeliveryError('not-configured','email-config');
  if (provider==='gmail') return sendGmailEmail({to,subject,text,env,fetchImpl});
  if (provider==='brevo') {
    const sender=value(env,'BREVO_SENDER_EMAIL');
    const valid=s=>typeof s==='string'&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
    if(!valid(sender)||!valid(to)||typeof subject!=='string'||/[\r\n]/.test(subject)) throw new EmailDeliveryError('invalid-mail-header','brevo-send');
    let response;
    try { response=await fetchImpl('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':value(env,'BREVO_API_KEY'),'Content-Type':'application/json',accept:'application/json'},body:JSON.stringify({sender:{email:sender,name:value(env,'BREVO_SENDER_NAME')||'MindTrack'},to:[{email:to}],subject,textContent:String(text||'')}),signal:AbortSignal.timeout(15000)}); }
    catch {throw new EmailDeliveryError('network-or-timeout','brevo-send');}
    let result={};try{result=await response.json();}catch{}
    if(!response.ok) throw new EmailDeliveryError('provider-rejected','brevo-send',response.status,SAFE.has(result?.code)?result.code:null);
    if(!result?.messageId) throw new EmailDeliveryError('invalid-provider-response','brevo-send',response.status);
    return true;
  }
  try {
    const {default:nodemailer}=await import('nodemailer');
    const transport=nodemailer.createTransport({host:value(env,'SMTP_HOST'),port:Number(env.SMTP_PORT||587),secure:env.SMTP_SECURE==='true',auth:env.SMTP_USER?{user:env.SMTP_USER,pass:env.SMTP_PASSWORD}:undefined,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:15000});
    const info=await transport.sendMail({from:env.SMTP_FROM||env.SMTP_USER,to,subject,text});
    if(!info.accepted?.length) throw new Error('Not accepted');
    return true;
  } catch {throw new EmailDeliveryError('provider-rejected','smtp-send');}
}
