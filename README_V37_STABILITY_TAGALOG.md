# MindTrack V37 — Quality assurance and stability update

Base: `MindTrack_V36_Transfer_Decline_Assessment_Full.zip`. No redesign, new schema, secret or dependency version changes. No live records were accessed or modified.

## Scope

1. Accounts and User Profiles (Super Admin): restore the informational **List refreshes automatically** label. Existing 30-second visible-page polling, focus/event updates and tables are retained. The label is not a button.
2. Transfer request success: one shared native dialog in Transfers, User Profiles and Counseling Requests. Success is displayed only after the request API resolves. All three paths guard against concurrent submission. Existing one-time transfer rules, decline reason, notification and authorization remain unchanged.
3. Referral slip: read the authorized referral through the existing API, retain the original legacy reason when the slip is absent/incomplete, and prefer the slip's recorded reason if present. The reason is rendered under PSU Referral Slip Details, not duplicated in Referral Information. No invented clinical information, no permission changes. Missing referrals show unavailable; legacy staff updates remain read-only and visible.
4. Schedule: day-before reminder remains unchanged; same-day recovery before the scheduled time uses the original notification identity so it cannot duplicate a prior advance notice. Unresolved past appointments get a one-time overdue notice within a **seven-day recovery window**. This is a deliberate bound to avoid flooding counselors with historic notifications on upgrade. Older unresolved sessions are still in Needs review, and no status is auto-completed/deleted. Manila local dates and clock are used. Five-minute worker interval retained.
5. New read-only health diagnostic for aggregate account integrity, rejection schema, embedded ID drift and email-outbox counts. Optional operator-only opaque IDs identify exact records for manual investigation. It never repairs records automatically or outputs passwords, addresses, names, tokens, email content or counseling notes by default.
6. Email diagnostic reports missing variable names and actionable provider errors, without showing their values. Sending a diagnostic is opt-in; it only sends to the configured sender and contains no student data. Provider acceptance does not prove inbox delivery.

## Update an existing V36 repository (PowerShell)

Download `MindTrack_V37_Incremental_Update.zip` into Downloads. Run each command separately and stop on errors. Confirm the current branch is `fix/mindtrack-staging-issues`, that V36 is the base, and `git status` is clean before applying.

```powershell
cd "$HOME\Downloads\MindTrack_GitHub_V21"
git status
git log -1 --oneline
git branch "backup-before-v37-$(Get-Date -Format yyyyMMdd-HHmmss)"
$zip = "$HOME\Downloads\MindTrack_V37_Incremental_Update.zip"
Test-Path $zip
Expand-Archive -Path $zip -DestinationPath "$HOME\Downloads\MindTrack_V37_Update" -Force
$patch = "$HOME\Downloads\MindTrack_V37_Update\MindTrack_V37_From_V36.patch"
Test-Path $patch
git apply --check "$patch"
git apply "$patch"
git diff --check
npm test
npm run build
```

If either Test-Path returns False, stop and locate the correct download. If patch compatibility, tests or build fail, do not commit/push. Expected V37: 355 tests passing.

After verification:

```powershell
git status --short
git add -- public/sw.js scripts/checkEmailDelivery.mjs scripts/checkSystemHealthV37.mjs server/scheduleReminderPlan.mjs server/scheduleReminderWorker.mjs server/systemHealthV37.mjs src/App.jsx src/components/TransferSuccessDialog.jsx src/pages/counselor/CounselorTransfers.jsx src/services/referralService.js src/utils/referralFields.mjs tests/accountListWalkInV27.test.mjs tests/counselorModalScheduleFollowup.test.mjs tests/scheduleV33.test.mjs tests/studentCounselorPdfFixes.test.mjs tests/uiV31.test.mjs tests/stabilityV37.test.mjs README_V37_STABILITY_TAGALOG.md
git diff --cached --stat
git commit -m "V37 - Fix remaining workflow inconsistencies and add safe health checks"
git push origin fix/mindtrack-staging-issues
```

Check Railway deployment for this commit and hard refresh the browser. Do not replace Railway variables, run seed scripts, or reset the database.

## Live database and email checks (authorized operator only)

Run these from the deployed application service or a trusted shell with working private database connectivity and the same environment as the application. Use Railway SSH if available/authorized (select the staging application service, not MySQL; consult `railway ssh --help` for your CLI version). A local `railway run` can load environment variables but does not run inside Railway's private network; the private MySQL host may be inaccessible locally.

```sh
node scripts/checkSystemHealthV37.mjs
node scripts/checkEmailDelivery.mjs
```

The health check is read-only. Exit 2 means operator review required (for example a nonzero account issue or missing email configuration); exit 1 means execution failed. Do not run any automatic deletion or merge. If the aggregate report indicates orphan/missing/mismatched accounts, take an approved database backup first. Have an authorized administrator compare exact account IDs and verified identity evidence against the original migration/source records and linked counseling/assessment records. Use `node scripts/checkSystemHealthV37.mjs --details` privately to identify exact opaque record IDs; **never send the detailed report, clinical records, credentials or student data in chat**. Same name is not sufficient evidence. A profile without an authentication account is not necessarily a disposable record. A wrong embedded ID is not an authorization to rewrite the account ID. Reconciliation is not performed by this package.

If the email configuration check succeeds, deliberately send one non-sensitive diagnostic message to the configured sender:

```sh
node scripts/checkEmailDelivery.mjs --send
```

For `accessNotConfigured` or `PERMISSION_DENIED`, check Gmail API is enabled in the same Google Cloud project as the OAuth client and confirm the reported permission reason. For `invalid_grant`/`unauthorized_client`/`invalid_scope`, verify the OAuth client, consent configuration, sender account and `gmail.send` scope, and securely renew the token if needed. Never publish or paste OAuth credentials. Check provider acceptance AND actual inbox receipt. Test rejection email using an authorized disposable pending account; verify re-registration and inspect the queue counts. Do not use real student accounts for destructive tests. No provider credentials have been altered by V37.

## Acceptance tests before defense

- Verify both admin pages display the non-clickable label and list refreshes, pending actions work, and existing layout stays the same.
- Send a transfer via each of the three entry points with authorized test accounts. Confirm modal only follows API success, dismiss it, check receiving notification, decline with reason, and confirm original counselor sees the decline in History. Verify unrelated counselor cannot read the reason.
- Open a legacy referral without a slip and a current referral with a slip as authorized counselor, staff referrer and admin; check exactly one recorded reason, status/remarks visibility, and no private notes leaked to unauthorized users.
- Confirm advance reminder, same-day catch-up and past-review behavior. Do not change real clock or real records for testing; use isolated test data or a dedicated environment. Review past appointments older than seven days manually from Needs review.
- Run the live health and email checks. Review remaining issues without automatically changing records.
- Retest assessment submission, the exact disclaimer and reminder, Walk-in Edit/Save, History and all role-specific light/dark/mobile layouts.

## Verification in the packaging environment

355/355 automated tests passed (346 existing plus 9 new); previous behavior-dependent assertions updated to check the restored label, shared dialog, and seven-day recovery. 189 JS/JSX/MJS files parsed with no syntax diagnostics. The database tests use mock/injected connections, not the live MySQL service. Full production build could not run: Vite 8.3.8 unavailable in the local dependency cache (`ENOTCACHED`, then `vite: not found`). Build must be rerun on the user's PC. Authenticated UI, real provider delivery and live MySQL reconciliation are pending. No guarantee of zero runtime errors before acceptance testing.
