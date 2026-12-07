import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sendGmailEmail} from '../server/gmailEmailDelivery.js';
import {emailConfigured,emailProvider,publicActionUrl,sendConfiguredEmail,safeEmailFailure} from '../server/emailDelivery.mjs';
const gmail={GMAIL_CLIENT_ID:'id',GMAIL_CLIENT_SECRET:'secret',GMAIL_REFRESH_TOKEN:'refresh',GMAIL_SENDER_EMAIL:'sender@gmail.com'};
const brevo={EMAIL_PROVIDER:'brevo',BREVO_API_KEY:'secret-key',BREVO_SENDER_EMAIL:'sender@example.org'};
const response=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
const message={to:'test@psu.edu.ph',subject:'Verify your MindTrack email',text:'https://example.org/confirm-email?oobCode=example'};
test('expired Gmail refresh token is distinguishable and safe to log',async()=>{
 await assert.rejects(sendGmailEmail({...message,env:gmail,fetchImpl:async()=>response(400,{error:'invalid_grant',error_description:'SECRET'})}),e=>{
  assert.deepEqual(safeEmailFailure(e),{stage:'google-oauth',reason:'provider-rejected',status:400,providerCode:'invalid_grant'});
  assert.ok(!JSON.stringify(safeEmailFailure(e)).includes('SECRET'));return true;
 });
});
test('Gmail permission failure is distinguished from OAuth failure',async()=>{
 await assert.rejects(sendGmailEmail({...message,env:gmail,fetchImpl:async(url)=>url.includes('oauth2')?response(200,{access_token:'secret'}):response(403,{error:{status:'PERMISSION_DENIED',message:'secret'}})}),e=>safeEmailFailure(e).stage==='gmail-send'&&safeEmailFailure(e).providerCode==='PERMISSION_DENIED');
});
test('Gmail retries explicit 401 once but not ambiguous network failure',async()=>{
 let calls=0;await sendGmailEmail({...message,env:gmail,fetchImpl:async(url)=>{calls++;return url.includes('oauth2')?response(200,{access_token:'temporary'}):calls===2?response(401,{}):response(200,{id:'ok'});}});assert.equal(calls,4);
 calls=0;await assert.rejects(sendGmailEmail({...message,env:gmail,fetchImpl:async(url)=>{calls++;if(url.includes('oauth2'))return response(200,{access_token:'x'});throw new Error('secret');}}));assert.equal(calls,2);
});
test('explicit Brevo provider ignores stale Gmail config and sends correct HTTPS payload',async()=>{
 const env={...gmail,...brevo};assert.equal(emailProvider(env),'brevo');assert.equal(emailConfigured(env),true);
 await sendConfiguredEmail({...message,env,fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.brevo.com/v3/smtp/email');assert.equal(opts.headers['api-key'],'secret-key');assert.deepEqual(JSON.parse(opts.body).to,[{email:message.to}]);assert.equal(JSON.parse(opts.body).textContent,message.text);return response(201,{messageId:'accepted'});}});
});
test('partial or unknown provider never silently falls back',async()=>{
 for(const env of [{...gmail,EMAIL_PROVIDER:'brevo'},{...gmail,EMAIL_PROVIDER:'unknown'}]){assert.equal(emailConfigured(env),false);await assert.rejects(sendConfiguredEmail({...message,env,fetchImpl:()=>assert.fail('must not send')}));}
});
test('Brevo rejected or missing provider receipt cannot be reported as success',async()=>{
 await assert.rejects(sendConfiguredEmail({...message,env:brevo,fetchImpl:async()=>response(401,{code:'unauthorized',message:'secret'})}),e=>safeEmailFailure(e).providerCode==='unauthorized');
 await assert.rejects(sendConfiguredEmail({...message,env:brevo,fetchImpl:async()=>response(201,{})}),e=>e.reason==='invalid-provider-response');
});
test('production verification links never default to localhost or insecure HTTP',()=>{
 for(const raw of ['', 'http://example.org','https://localhost','https://127.0.0.1','https://example.org/path','https://a:b@example.org']) assert.throws(()=>publicActionUrl({NODE_ENV:'production',PUBLIC_BASE_URL:raw}));
 assert.equal(publicActionUrl({NODE_ENV:'production',PUBLIC_BASE_URL:'https://example.org/'}),'https://example.org');
 assert.equal(publicActionUrl({}),'http://localhost:5173');
});
test('resend preserves previous valid tokens, password reset invalidates all outstanding reset tokens',()=>{
 const source=readFileSync(new URL('../server/app.js',import.meta.url),'utf8');
 assert.match(source,/DELETE FROM auth_tokens WHERE account_id=\? AND purpose=\? AND expires_at <= NOW\(3\)/);
 assert.match(source,/SELECT id FROM accounts WHERE id=\? FOR UPDATE/);
 assert.match(source,/UPDATE auth_tokens SET used_at=NOW\(3\) WHERE account_id=\? AND purpose='reset' AND used_at IS NULL/);
 assert.match(source,/if \(!account.email_verified_at\) throw httpError\(403/);
 assert.match(source,/account\.approval_status !== 'Approved'/);
});
