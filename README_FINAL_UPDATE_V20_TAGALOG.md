# MindTrack consolidated update V20 — email recovery + PDF revisions

## Source and verification status
This package is reconstructed from the uploaded `MindTrack_PDF_Fixes_FULL.zip` (which includes the Teaching/Non-teaching/Super Admin changes), then the available Student/Counselor, Verification Notice, and Counselor UI/Schedule follow-up patches. The two re-uploaded PDFs are byte-identical to the earlier copies. The final source includes additional V20 email changes. This is not a live checkout of the latest GitHub branch, and no Railway database or credentials were accessed. Do not overwrite newer GitHub changes blindly.

## Priority 1 — restore verification delivery
The screenshot reports that the account was created but the provider rejected delivery. A prior Railway log shows a generic notification-email provider rejection; that alone does not establish the exact Google error. External Testing OAuth refresh tokens for Gmail scopes expire after seven days. The new code cannot regenerate revoked Google credentials without the authorized sender's consent. It now provides sanitized logs that distinguish `google-oauth`, `gmail-send`, `brevo-send`, configuration errors, HTTP status, and allowlisted provider codes. Provider selection is explicit; no silent fallback or verification bypass.

### Option A — retain Gmail (least configuration change)
In Railway **staging → mindtrack-psu-web → Variables**, set or retain:
- `EMAIL_PROVIDER=gmail` (optional if existing Gmail variables are present)
- `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET`: existing MindTrack OAuth client
- `GMAIL_REFRESH_TOKEN`: currently valid refresh token from the same OAuth client and authorized sender
- `GMAIL_SENDER_EMAIL`: the authorized MindTrack sender account
- `PUBLIC_BASE_URL=https://mindtrack-psu-web-staging.up.railway.app` (confirm actual origin first)
- `APP_ORIGIN=https://mindtrack-psu-web-staging.up.railway.app`
- `NODE_ENV=production`

If `invalid_grant` is reported, use Google OAuth Playground with your own existing OAuth client credentials, offline access and consent prompt, and the `https://www.googleapis.com/auth/gmail.send` scope. The OAuth client must permit `https://developers.google.com/oauthplayground` as a redirect URI. Sign in as the authorized sender and exchange the authorization code for a new refresh token. Update only the secret in Railway, deploy, and test. Never share the token or client secret. The seven-day expiration continues while External Testing is enabled; production status and Google's applicable verification requirements must be addressed separately.

### Option B — Brevo HTTPS (alternative to Google OAuth)
Create an account at https://www.brevo.com/ and authorize a sender; authenticate the sender domain if required. Create a transactional API key. Confirm organizational approval for the provider and its data processing, especially because MindTrack handles confidential counseling information. The code transmits account email addresses and necessary generic verification/reset/notification messages only, not clinical notes or scores. Provider limits and sender approval still apply.

In the same Railway service set:
- `EMAIL_PROVIDER=brevo`
- `BREVO_API_KEY` = your private transactional API key
- `BREVO_SENDER_EMAIL` = your authorized sender email
- `BREVO_SENDER_NAME=MindTrack`
- same `PUBLIC_BASE_URL`, `APP_ORIGIN`, `NODE_ENV` as above.

Old Gmail variables can remain during evaluation; the selected provider is the only one used. No Google refresh token is needed for Brevo. The recipient remains the user's registered institutional Gmail inbox. Do not change the student's email to the sender email. HTTPS API, not SMTP relay, is used for Brevo. Free tier subject to current terms and limits. API acceptance does not prove inbox delivery. Verify actual receipt.

### Live check (after deployment)
In the Railway application service terminal (`railway ssh`, choose correct project/environment/service):
```
node scripts/checkEmailDelivery.mjs
node scripts/checkEmailDelivery.mjs --send
```
The first checks config presence and public URL. The second sends exactly one generic diagnostic to the configured sender. Neither connects to MySQL or prints credentials. Example failure: `{"stage":"google-oauth","reason":"provider-rejected","status":400,"providerCode":"invalid_grant"}`. `invalid_client` means inspect the client credentials; Gmail send 403 means inspect scope/API policy; 429 means inspect provider limits. For Brevo inspect sender authorization, API key and transactional logs. Check sender inbox and spam. If necessary temporarily set `MINDTRACK_EMAIL_NOTIFICATIONS_ENABLED=false` to reduce competing generic email traffic; it does not disable verification/reset or in-app notifications. Re-enable it when delivery is stable.

Then use an existing unverified authorized test account: enter its institutional email/password on Login, click Resend verification email, open the received link, and verify pending Super Admin approval. Test a new registration and password reset. No need to re-register affected accounts. Successful provider acceptance is not guaranteed delivery; check inbox and verify the link works. Existing valid verification links survive resend failures until expiration. Multiple valid reset links are invalidated on successful password reset; session revocation retained. Rejected/disabled accounts cannot resend. Production no longer falls back to localhost links. No database schema migration required for V20 mail changes.

## PDF acceptance checklist (manual staging QA required)

### Teaching / Non-teaching / Super Admin PDF
- p1–3: both staff roles: Notifications → View Update and History → View referral updates open My Referral Updates tab; each staff referrer can see the public counselor remarks and status below their own slip. Private notes stay restricted.
- p4 and p6: Dashboard View Assessments opens the student's read-only Psychological Assessment, and switching older assessment attempts changes selected score/details; close doesn't reopen the previous selection.
- p5: rejected registrations hidden by default from Accounts and User Profiles; audit history retained (not permanently deleted). Test filter/search layout and pending/approved actions.
- p6–7: Super Admin counselor remarks remain read-only, walk-in cards and View Details modal are responsive; no confidential clinical notes shown to Admin; dark mode contrast.

### Student / Counselor PDF
- p1–2: approved email-verified student can see matching prior walk-in entries, using student number and/or verified institutional email; contradictory identifiers or duplicate number-only matches must not auto-link. Verify student identity during approval; number-only matching relies on approved profile identity. Terminated walk-ins appear in History; active linked walk-ins prevent a new counseling request in UI and server transaction.
- p3: submit complete assessment using authorized test student; own draft deletion allowed but not another user's draft. Student notifications open the correct Counseling/Monitoring route and request where supported.
- p4: counselor referral recommendations follow the private counseling documentation, and previous assessment attempts are selectable.
- p5: walk-in detail dialog has independent scroll, close controls, organized sections; successful transfer opens confirmation modal and receiving counselor still needs to approve.
- p5–6: counselor receives in-app day-before reminders for confirmed sessions, checked every 15 minutes while service runs; uses Asia/Manila calendar dates. Notification opens the appointment date; past active appointments appear in separate review list, not automatically terminated/deleted. Reminder is not an email/SMS or a guarantee if service is offline.
- p6: counseling status cards have color, review light/dark mode on phone and desktop.

## Local and deployment steps
1. Extract ZIP in a new folder; do not replace your existing repository or `.env` wholesale. Use Node 22.12+ (package engine also supports Node 20.19+), npm, and existing local MySQL. Copy `.env.example` to `.env` only for new local setup, filling values privately. Never put Railway credentials into Git.
2. Run `npm ci`, `npm test`, `npm run build`, then `npm run dev:full` to test with authorized non-production records. Production build is mandatory before deployment.
3. If applying the separate incremental V20 patch, it is based on the reconstructed project after the three earlier patches. `git status -sb`, verify branch, `git apply --check --index <path>`, then `git apply --index <path>` only when compatible. Check `git diff --cached --stat` and `git diff --cached` before commit. Do not use `git add .` with backup files or credentials. If patch conflicts, stop and reconcile with the latest GitHub source; do not force overwrite. The full ZIP is the consolidated review copy and can also be compared using a diff tool.
4. Commit and push only the reviewed changes to `fix/mindtrack-staging-issues`, verify Railway staging deployment, set the email provider variables, run live diagnostic and acceptance checklist. Do not merge to main until staging is verified.

## Tests actually run
- `node --test tests/*.test.mjs`: 285 passed, 0 failed (includes 8 new email tests, 19 previous PDF-related focused checks, and existing regression coverage).
- TypeScript parser syntax check: 171 JS/JSX/MJS files, zero parser diagnostics. This is not a type check or a production bundle.
- Three prior failures were addressed: fixed-date transfer fixture frozen at intended date; assessment close assertion reconciled with real current guard and URL prioritized on close; old installer now checks existing X handler instead of trusting marker, with test targeting actual X.
- Production build blocked: npm registry DNS unavailable; `npm run build` returns `vite: not found` because dependencies could not be installed. Live MySQL, email credentials, inbox receipt, browser rendering and actual Railway deployment are untested. The simulated email tests use fake fetch responses and do not send real emails. No claim of zero runtime errors.
- Automatic real-counselor replacement/migration is not part of the two PDFs and is not added here; do not deactivate demo accounts until a separate authorized migration is implemented and tested.

References: https://developers.google.com/identity/protocols/oauth2 ; https://developers.brevo.com/reference/send-transac-email
