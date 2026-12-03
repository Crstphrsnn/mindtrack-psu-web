MINDTRACK V56 - AUTOMATIC ACCOUNT APPROVAL EMAIL
Base: MindTrack V55 Counseling Fixes (commit 6139a82 on fix/mindtrack-staging-issues).

WHAT CHANGED
- After a successful Super Admin approval, a server-only email job is saved in the same MySQL transaction as the approval.
- Eligible roles: student, teaching, non-teaching, counselor. The recipient is the verified registered PSU institutional email in accounts, never a user-supplied destination from the approval request.
- The existing Gmail API/Brevo/SMTP configuration delivers the email, with subject "Your MindTrack Account Has Been Approved" and a link to PUBLIC_BASE_URL/login.
- The worker polls every 30 seconds and retries failures using the existing exponential backoff. It checks that the account is still approved, verified, enabled and has the same email before sending. One durable job per account prevents repeated queuing; as with an external mail provider, a crash after acceptance but before recording completion may result in a duplicate email.
- Both Super Admin views report "Automatic approval email queued for delivery" only when the API reports queued. Queueing does not confirm inbox delivery.
- Approval notifications are transactional and independent of the optional generic notification email flag. Existing approval, rejection, verification, password recovery, counselor replacement, counseling and session history workflows remain in place.
- System health report includes aggregate approval email outbox counts; no recipient addresses or clinical information are exposed. No SQL schema migration, new dependencies, database reset, or retroactive mass email is needed.

APPLY IN POWERSHELL (from existing clean V55 repository)
  git switch fix/mindtrack-staging-issues
  git pull --ff-only origin fix/mindtrack-staging-issues
  git branch backup-before-v56
  $update = "$HOME\Downloads\MindTrack_V56_Update"
  Expand-Archive -Path "$HOME\Downloads\MindTrack_V56_Approval_Email_Update.zip" -DestinationPath $update -Force
  $patch = "$update\MindTrack_V56_From_V55.patch"
  git apply --check "$patch"
  # Stop if any error appears. Otherwise:
  git apply "$patch"
  git diff --check
  npm ci
  npm test
  npm run build
  # Only after tests and build succeed and you review changes:
  git add .
  git commit -m "V56: Send automatic account approval emails"
  git push origin fix/mindtrack-staging-issues
  railway deployment list

LIVE STAGING VERIFICATION
- Confirm Railway deployment commit and the existing email configuration in staging. PUBLIC_BASE_URL must be the staging public HTTPS origin (no /login suffix). Use the existing provider credentials and verified sender; do not expose secrets or replace working settings unnecessarily.
- Register an authorized test institutional account, verify its email and approve it as Super Admin. Student approval still requires the existing counselor assignment checks. Do not use real student records for test approvals.
- Verify the admin message says queued. Check the authorized test mailbox and spam folder, then open the login link and sign in. Account approval remains successful if delivery fails; the worker retries. Existing approved users do not receive retroactive mail.
- If no email arrives, check Railway logs for "MindTrack approval-email delivery failed" (sanitized diagnostic). Missing email configuration leaves jobs pending. Provider acceptance is not a guarantee of inbox placement.
- Do not run seed:demo, reset MySQL, or force push. Production is not changed by a staging-only push unless configured to deploy that branch.

VALIDATION
395/395 automated tests passed (389 existing, 6 new), including approval-route checks, queue deduplication, eligibility, cancellation, retry, rollback, and private outbox checks. Server JS syntax and Git diff checks passed. Live MySQL, provider delivery, and production Vite build were not verified here: Vite dependency was unavailable in the offline cache. Run npm ci and npm run build locally before pushing.
