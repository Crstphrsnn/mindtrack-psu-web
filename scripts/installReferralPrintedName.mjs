// MindTrack staging: rename the referral form's user-facing typed signature field to Printed Name.
// Retains legacy form.signatureName/slip.signatureName for backwards-compatible persisted referrals.
import fs from 'node:fs';
import path from 'node:path';

const choice = process.argv[2];
if (!['--check', '--install'].includes(choice)) {
  console.error('Usage: node scripts/installReferralPrintedName.mjs --check|--install');
  process.exit(2);
}

const changes = [
  {
    filename: 'src/App.jsx',
    changes: [
      {
        old: '              Signature over Printed Name',
        next: '              Printed Name',
        description: 'Referral form label',
        expectedAlreadyInstalled: '              Printed Name',
      },
      {
        old: 'Your typed signature must match your registered full name.',
        next: 'Printed name must match your registered full name.',
        description: 'Referral form validation',
        expectedAlreadyInstalled: 'Printed name must match your registered full name.',
      },
      {
        old: '            <p className="referral-slip-signature-note">Your typed name is an acknowledgment of the referral you are submitting; it is not a handwritten signature.</p>',
        next: '',
        description: 'Remove signature acknowledgment text',
        expectedAlreadyInstalled: null,
      },
    ],
  },
  {
    filename: 'src/services/referralService.js',
    changes: [
      {
        old: 'Typed signature must match the referring account name.',
        next: 'Printed name must match the referring account name.',
        description: 'Server-facing referral validation error',
        expectedAlreadyInstalled: 'Printed name must match the referring account name.',
      },
    ],
  },
];
function occurrences(haystack, needle) {
  return needle ? haystack.split(needle).length - 1 : 0;
}

let edits = [];
for (const item of changes) {
  const absolute = path.resolve(process.cwd(), item.filename);
  if (!fs.existsSync(absolute)) {
    console.error(`Missing file: ${item.filename}. Run this from the MindTrack project root.`);
    process.exit(1);
  }
  const original = fs.readFileSync(absolute, 'utf8');
  let updated = original;
  for (const change of item.changes) {
    const matches = occurrences(updated, change.old);
    if (matches > 1) {
      console.error(`Ambiguous ${change.description}: ${matches} matches in ${item.filename}. Nothing changed.`);
      process.exit(1);
    }
    if (matches === 1) {
      updated = updated.replace(change.old, change.next);
    } else if (change.expectedAlreadyInstalled && occurrences(updated, change.expectedAlreadyInstalled) === 1) {
      // Already installed. Leave it alone.
    } else if (change.expectedAlreadyInstalled === null && !updated.includes('referral-slip-signature-note')) {
      // The old signature note is already gone.
    } else {
      console.error(`Incompatible code for ${change.description} in ${item.filename}. Nothing changed.`);
      process.exit(1);
    }
  }
  edits.push({ ...item, absolute, original, updated });
}

const count = edits.filter(x => x.original !== x.updated).length;
if (choice === '--check') {
  console.log(count ? `Compatible: ready to update ${count} file(s).` : 'Already installed: Printed Name only.');
  process.exit(0);
}
for (const item of edits) {
  if (item.original === item.updated) continue;
  const backup = `${item.absolute}.before-printed-name.bak`;
  if (!fs.existsSync(backup)) fs.copyFileSync(item.absolute, backup, fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(item.absolute, item.updated);
  console.log(`Updated ${item.filename} (backup: ${path.basename(backup)})`);
}
console.log(count ? 'Referral form now says Printed Name only. No schema/data migration required.' : 'No changes needed: already installed.');
