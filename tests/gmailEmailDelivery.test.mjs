import test from 'node:test';
import assert from 'node:assert/strict';
import { gmailConfigured, gmailAttempted, sendGmailEmail, GmailDeliveryError } from '../server/gmailEmailDelivery.js';
const config = {GMAIL_CLIENT_ID:'id',GMAIL_CLIENT_SECRET:'private',GMAIL_REFRESH_TOKEN:'refresh',GMAIL_SENDER_EMAIL:'sender@gmail.com'};
test('Gmail requires all four server-only environment variables', () => {
  assert.equal(Boolean(gmailConfigured({})),false);
  assert.equal(gmailAttempted({GMAIL_CLIENT_ID:'id'}),true);
  assert.equal(Boolean(gmailConfigured(config)),true);
});
test('Gmail refreshes OAuth token and sends RFC2822 base64url MIME over HTTPS', async () => {
  const calls=[];
  const fetchImpl=async (url,options) => {calls.push({url,options}); return {ok:true,status:200,json:async()=>url.includes('oauth2')?{access_token:'temporary-token'}:{id:'gmail-id'}};};
  await sendGmailEmail({to:'test@psu.edu.ph',subject:'Verify your MindTrack email',text:'Hello!',env:config,fetchImpl});
  assert.equal(calls.length,2);
  assert.equal(calls[0].url,'https://oauth2.googleapis.com/token');
  assert.equal(calls[0].options.body.get('grant_type'),'refresh_token');
  assert.equal(calls[1].url,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  assert.equal(calls[1].options.headers.Authorization,'Bearer temporary-token');
  const raw=JSON.parse(calls[1].options.body).raw;
  const mime=Buffer.from(raw,'base64url').toString('utf8');
  assert.match(mime,/From: MindTrack <sender@gmail.com>/);
  assert.match(mime,/To: test@psu.edu.ph/);
  assert.match(mime,/Subject: Verify your MindTrack email/);
  assert.match(mime,/SGVsbG8h/);
});
test('Gmail refuses missing config and header injection', async()=>{
  await assert.rejects(sendGmailEmail({to:'test@psu.edu.ph',subject:'test',text:'x',env:{}}), e=>e instanceof GmailDeliveryError && e.reason==='not-configured');
  await assert.rejects(sendGmailEmail({to:'test@psu.edu.ph\r\nBcc: evil@example.org',subject:'test',text:'x',env:config}),e=>e.reason==='invalid-mail-header');
});
test('Gmail returns sanitized provider failures without leaking secrets', async()=>{
  await assert.rejects(sendGmailEmail({to:'test@psu.edu.ph',subject:'test',text:'x',env:config,fetchImpl:async()=>({ok:false,status:400,json:async()=>({error:'secret private'})})}),e=>e instanceof GmailDeliveryError && e.reason==='provider-rejected' && !e.message.includes('private'));
});
