// One-time, source-aware installer for MindTrack's current MySQL app.js.
// Supports the existing SMTP, optional Resend, and prior registration fixes.
// Run in the project root: node scripts/installGmailApiFix.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const path = resolve('server/app.js');
let source = readFileSync(path,'utf8');
if (source.includes("from './gmailEmailDelivery.js'")) {
  console.log('Gmail API backend integration already installed. No changes made.');
  process.exit(0);
}
const requireReplace = (from,to,detail) => {
  if (!source.includes(from)) throw new Error(`Unexpected app.js version (${detail}). File unchanged; do not force installation.`);
  source = source.replace(from,to);
};
requireReplace("import nodemailer from 'nodemailer';", "import nodemailer from 'nodemailer';\nimport { gmailConfigured, gmailAttempted, sendGmailEmail } from './gmailEmailDelivery.js';",'imports');

const urlLine = "  const url = purpose === 'verify' ? `${site}/confirm-email?oobCode=${encodeURIComponent(token)}` : `${site}/reset-password?oobCode=${encodeURIComponent(token)}`;";
const gmailBlock = `
  // Prefer Gmail HTTPS API when it is configured. A partial Gmail config must fail closed.
  if (gmailAttempted()) {
    if (!gmailConfigured()) throw httpError(503,'mail/not-configured',
      'Complete GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and GMAIL_SENDER_EMAIL in Railway staging.');
    try {
      await sendGmailEmail({
        to: email,
        subject: purpose === 'verify' ? 'Verify your MindTrack email' : 'Reset your MindTrack password',
        text: \`Hello \${name || 'MindTrack user'},\\n\\nOpen the link below to \${purpose === 'verify' ? 'verify your PSU email' : 'reset your password'}:\\n\${url}\\n\\nIf you did not request this message, ignore it.\`,
      });
      return;
    } catch (error) {
      // Do not log refresh tokens, access tokens, recipient emails, or message body.
      console.error('MindTrack Gmail API failed:', error.reason || 'unknown', error.status || '');
      throw httpError(503,'mail/gmail-delivery-failed',
        'Gmail verification email could not be delivered. Your account may already exist; check Gmail OAuth and use Resend verification.');
    }
  }
`;
requireReplace(urlLine,urlLine+gmailBlock,'sendActionEmail');

// Prior fixes use either SMTP_HOST directly or the Resend hasEmailDelivery helper.
const oldGuardSMTP = "if (isProduction && !process.env.SMTP_HOST) throw httpError(503,'mail/not-configured'";
const oldGuardResend = "if (isProduction && !hasEmailDelivery()) throw httpError(503,'mail/not-configured'";
if(source.includes(oldGuardSMTP)) {
  requireReplace(oldGuardSMTP,"if (isProduction && !gmailConfigured() && !process.env.SMTP_HOST) throw httpError(503,'mail/not-configured'",'registration guard SMTP');
} else if(source.includes(oldGuardResend)) {
  requireReplace(oldGuardResend,"if (isProduction && !gmailConfigured() && !hasEmailDelivery()) throw httpError(503,'mail/not-configured'",'registration guard Resend');
} else throw new Error('Unexpected registration gate; file unchanged.');

// Preserve existing 503 mail errors from previous patches, but allow new Gmail error.
if (source.includes("'mail/verification-delivery-failed'].includes(error.code)")) {
  requireReplace("'mail/verification-delivery-failed'].includes(error.code)","'mail/verification-delivery-failed','mail/gmail-delivery-failed'].includes(error.code)",'mail error whitelist');
} else if(source.includes("'mail/delivery-unavailable','mail/verification-delivery-failed'].includes(error.code)")) {
  requireReplace("'mail/delivery-unavailable','mail/verification-delivery-failed'].includes(error.code)","'mail/delivery-unavailable','mail/verification-delivery-failed','mail/gmail-delivery-failed'].includes(error.code)",'mail error whitelist');
} else if(source.includes('if(error.status && error.status<500)')) {
  requireReplace('if(error.status && error.status<500)',"if(error.status && (error.status<500 || (error.status===503 && ['mail/not-configured','mail/gmail-delivery-failed'].includes(error.code))))",'mail error whitelist');
} else throw new Error('Unknown error middleware; file unchanged.');

const backup = resolve('server/app.js.before-gmail-api.bak');
if (existsSync(backup)) throw new Error('Backup already exists. Review before installing again.');
writeFileSync(backup,readFileSync(path));
writeFileSync(path,source);
console.log('Installed Gmail HTTPS API in server/app.js; previous app.js saved as server/app.js.before-gmail-api.bak');
