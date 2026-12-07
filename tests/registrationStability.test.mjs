import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAuthRateLimiters } from '../server/authRateLimits.mjs';
import { fetchPsgcItems } from '../src/services/psgcFetch.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('auth budgets use distinct limiter instances and preserve the original limit', () => {
  const configs = [];
  const limiters = createAuthRateLimiters(options => { configs.push(options); return { options }; });
  assert.equal(new Set(Object.values(limiters)).size, 6);
  for (const config of configs) {
    assert.equal(config.limit, 12);
    assert.equal(config.windowMs, 900000);
    assert.equal(config.standardHeaders, 'draft-7');
  }
});
test('rate limit response is JSON with a usable error code and wait estimate', () => {
  const { registration } = createAuthRateLimiters(options => options);
  let status, body;
  const res = { status(value) { status = value; return this; }, json(value) { body = value; } };
  registration.handler({ rateLimit: { resetTime: new Date(Date.now() + 61000) } }, res, null, { statusCode: 429, windowMs: 900000 });
  assert.equal(status, 429);
  assert.equal(body.code, 'auth/too-many-requests');
  assert.match(body.error, /registration.*2 minute/);
});
test('server routes use the correct independent auth budgets', () => {
  const server = read('server/app.js');
  const routes = { register:'registration', login:'credentials', 'resend-verification':'credentials', 'forgot-password':'recovery', 'verify-email':'verification', 'reset-valid':'reset', 'reset-password':'reset', 'change-password':'changePassword' };
  for (const [route, bucket] of Object.entries(routes)) assert.match(server, new RegExp(`'/api/auth/${route}'\\s*,\\s*(?:requireSession,)?\\s*authLimits\\.${bucket}\\b`));
  assert.match(server, /if \(account.approval_status !== 'Approved'\)/);
  assert.match(server, /if \(!account.email_verified_at\)/);
  assert.match(server, /auth\/duplicate-counselor/);
  assert.match(server, /auth\/counselor-directory-incomplete/);
});
test('registration does not block on an unavailable directory preview', () => {
  const source = read('src/pages/auth/Register.jsx');
  const submit = source.slice(source.indexOf('async function submit(e)'), source.indexOf('if (!firebaseEnabled)'));
  assert.doesNotMatch(submit, /counselorDirectoryRows\.(loading|error)/);
  assert.match(submit, /err.status === 429/);
  assert.match(submit, /privacyConsent:/);
  assert.match(submit, /await register\(/);
});
const noPause = async () => {};
test('address lookup retries a transient network failure and accepts wrapped data', async () => {
  let calls = 0;
  const result = await fetchPsgcItems('/regions', { pause:noPause, fetchImpl: async () => { if (++calls === 1) throw new Error('network'); return { ok:true, json:async()=>({data:[{code:'01',name:'Sample'}]}) }; } });
  assert.equal(calls, 2);
  assert.equal(result[0].code, '01');
});
test('address lookup retries 503 but not a permanent 404', async () => {
  for (const [status, expected] of [[503,2],[404,1]]) {
    let calls=0;
    await assert.rejects(fetchPsgcItems('/regions',{ pause:noPause,fetchImpl:async()=>{calls++;return {ok:false,status};}}), /Unable to load/);
    assert.equal(calls,expected);
  }
});
test('address lookup aborts stalled requests and returns an error after two attempts', async () => {
  let calls=0;
  await assert.rejects(fetchPsgcItems('/regions',{timeoutMs:5,pause:noPause,fetchImpl:async(_url,{signal})=>{calls++;return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true}));}}), /Unable to load/);
  assert.equal(calls,2);
});
