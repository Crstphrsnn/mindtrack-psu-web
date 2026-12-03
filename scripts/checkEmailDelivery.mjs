// Run in the application service, not in the database service. No database access.
import 'dotenv/config';
import {emailProvider,emailConfigured,publicActionUrl,sendConfiguredEmail,safeEmailFailure} from '../server/emailDelivery.mjs';
const provider=emailProvider();
const configured=emailConfigured();
let publicUrlValid=false; try{publicActionUrl(); publicUrlValid=true;}catch{}
const required = provider==='gmail'?['GMAIL_CLIENT_ID','GMAIL_CLIENT_SECRET','GMAIL_REFRESH_TOKEN','GMAIL_SENDER_EMAIL']:provider==='brevo'?['BREVO_API_KEY','BREVO_SENDER_EMAIL']:provider==='smtp'?['SMTP_HOST']:[];
const missingVariables=required.filter(key=>!String(process.env[key]||'').trim());
console.log(JSON.stringify({provider:['gmail','brevo','smtp','none'].includes(provider)?provider:'unsupported',configured,publicUrlValid,missingVariables}));
if (!configured||!publicUrlValid) {process.exitCode=1;}
else if (process.argv.includes('--send')) {
  const to=provider==='gmail'?process.env.GMAIL_SENDER_EMAIL:provider==='brevo'?process.env.BREVO_SENDER_EMAIL:process.env.SMTP_USER || process.env.SMTP_FROM;
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(to||'').trim())) { console.error('Diagnostic requires a plain sender email address. No message sent.'); process.exitCode=1; } else {
  try {await sendConfiguredEmail({to:String(to||'').trim(),subject:'MindTrack email diagnostic',text:'This is a delivery test. No student information is included.'});console.log('Provider accepted diagnostic email. Confirm receipt in the sender inbox.');}
  catch(error){const failure=safeEmailFailure(error); console.error(JSON.stringify(failure));
    if(failure.providerCode==='accessNotConfigured') console.error('Enable Gmail API in the Google Cloud project that owns the OAuth client.');
    if(['invalid_grant','invalid_client','unauthorized_client','invalid_scope','insufficientPermissions'].includes(failure.providerCode)) console.error('Review the OAuth client, sender account, gmail.send scope and refresh token in Railway. Never paste credentials into chat.');
    process.exitCode=1;}
  }
} else console.log('Configuration check only. Add --send to send one diagnostic email to the configured sender.');
