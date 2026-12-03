# MindTrack V25 — Automatic rejection notice and re-registration

## Behavior
- Both Super Admin pages use a confirmation dialog only. No rejection message needs to be typed.
- The rejection, session/token revocation, and server-only email job are committed in the same transaction. Rejected accounts stay hidden in both admin lists. A fixed audit reason is stored if none is provided.
- A background worker checks the durable MySQL documents outbox on startup and every 30 seconds. It sends the fixed English notice to the rejected registration's PSU email using the configured Gmail/Brevo/SMTP provider. It retries provider failures with backoff, even when the optional ordinary notification email setting is disabled. A queued notice is not proof of inbox delivery. A crash after provider acceptance but before recording success can cause a duplicate notice.
- Rejected users cannot sign in; the login message directs them to register again. Existing rejected users can also register again, but V25 does not retroactively send notices for previous rejections.
- New registration with a previously rejected email is allowed only for a disabled Rejected self-registration account. The old account ID, documents and audit record are preserved; its login email is replaced with a reserved `.invalid` address and the original email is retained in a server-only archive. A new ID, password hash, profile, privacy consent, email verification token and Pending approval status are created in the same transaction. Old sessions and tokens are revoked. Approved/pending accounts cannot be replaced. No migration or database reset required.
- This does not bypass verification, approval or counselor assignment requirements.

## Installation
Use the V24-to-V25 patch on a clean V24 branch, or the cumulative V23-to-V25 patch on a clean V23 branch. Do not apply both. Preserve your existing dependency versions. Use `git apply --check` before `git apply`, `git diff --check`, `npm ci`, `npm test`, `npm run build`, review the changed files and commit/push only after success. Full ZIP is a snapshot of supplied V24 plus V25, not a copy of live Railway or newer local dependency changes.

## Validation
318 Node automated tests passed, including 12 new tests and updated existing assertions. The new database and mail tests use simulated transactions/providers; real MySQL and authenticated Railway testing are not performed. Offline npm ci failed because Vite 8.3.8 was not cached, so no production build was verified here. Gmail API must be enabled and OAuth valid; existing provider failures will delay email delivery. Do not expose secrets.

## Staging acceptance test
1. Register a disposable PSU account and verify the email. Do not use an actual student's account for destructive tests.
2. Super Admin rejects it from either list; confirm only, verify the row disappears and the old login shows the rejection notice.
3. Check the PSU mailbox and spam for “MindTrack Account Registration Rejected”. Check Railway logs for sanitized rejection-email delivery errors if needed.
4. Register again using the same email, complete fresh verification, and approve the new account. Check that the new account can sign in; previous audit records remain hidden.
5. Repeat with the other registration roles as appropriate. Confirm already approved and pending accounts cannot be replaced. Confirm no unintended changes to counseling records and dark mode.
