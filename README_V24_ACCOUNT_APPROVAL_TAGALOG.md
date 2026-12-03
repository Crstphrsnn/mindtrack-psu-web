# MindTrack V24 — Account Approval and Rejection Cleanup

Base: V23 All Roles Dark Mode full source package. V23 dark mode and all earlier features are retained. Prefer applying the V24 incremental patch on the deployed V23 GitHub branch: the full ZIP is based on the earlier packaged dependency files, not a fresh clone of the live repository.

## Changes
- Both Super Admin lists use the same authenticated `/api/accounts/active` endpoint. It joins MySQL `accounts` to `documents` (profiles) on the real account ID. The database account owns the ID, role, email, enabled state, verification state and approval status; legacy JSON fields cannot overwrite them. Two users with the same name are kept separate.
- Orphan profiles, accounts missing valid profiles and conflicting email/role identities are excluded from actionable lists and reported as aggregate counts. They are NOT automatically matched by name, re-created, approved or deleted. If counts appear, use an authorized database administrator to reconcile the source records safely.
- Approval locks the account row in the transaction, checks pending/active status and verified institutional email, retains the required verified counselor assignment for students, and updates account plus profile together. All pre-existing role and counselor permissions are retained.
- Rejection disables the pending account, persists the reason and reviewer/time, revokes sessions and removes the row from both admin lists immediately and after refresh. No hard deletion: the audit record and unique email remain in MySQL. Rejected accounts cannot log in or re-register using the same email without an authorized recovery process. Approved accounts cannot be rejected through this action.
- Lists refresh on window focus, action completion and the explicit refresh button; stale overlapping requests cannot replace newer results. Service worker cache version changed for V24. No database reset or new table is needed if the existing approval enum supports Rejected.

## Install the incremental patch (recommended)
PowerShell in existing Git repository:

```powershell
cd "$HOME\Downloads\MindTrack_GitHub_V21"
git status
git branch --show-current
git pull --ff-only origin fix/mindtrack-staging-issues
git branch "backup-before-v24-$(Get-Date -Format yyyyMMdd-HHmmss)"
$patch = "$HOME\Downloads\MindTrack_V24_Account_Approval.patch"
git apply --check "$patch"
git apply "$patch"
git diff --check
npm ci
npm test
npm run build
```

Only proceed if the working tree was clean, branch correct, patch applies, and tests/build pass. Review `git status` and stage only V24 files. Push the V24 commit to `fix/mindtrack-staging-issues`. No changes to Railway variables are required. Verify the GitHub-triggered deployment and hard refresh the browser. Do not copy full ZIP over newer security/dependency upgrades.

## Live acceptance tests (staging, authorized test accounts only)
1. Open User Profiles and Account Management. Check pending verified registrations are visible and actionable. Check unverified accounts have an email-verification hint and cannot be approved.
2. Approve an intended verified test account (student requires an approved verified counselor). Confirm the status is Approved in both lists after refresh and the approved test user can log in.
3. Reject a separate disposable pending registration; verify it disappears from both lists immediately and after refresh/relogin. Verify rejected login is blocked. Do not use genuine students merely to test rejection.
4. If integrity notice appears, run the read-only aggregate diagnostic in the deployed Railway service (SSH or service console): `node scripts/auditAccountApprovalV24.mjs`. It reports no names, emails, passwords, or IDs. If `rejectionSchemaSupported` is false, an authorized admin should back up staging and follow the existing `scripts/migrateAccountRejection.mjs` instructions. No migration is auto-run by V24. If orphan/missing/mismatched counts are nonzero, inspect privately with the authorized administrator; no blind account recreation.

## Validation and limitations
306 Node tests passed, including 13 new tests (projection, SQL query shape, real route callbacks with an in-memory transactional DB double, role approval, rejection and rollback). JavaScript/JSX parsing passed. No live MySQL connection or authenticated Railway access was used. Production build was not completed because Vite was unavailable in the offline npm cache; run npm ci and npm run build locally. The original screenshot proves a 404 message, but the exact live record causing it has not been audited. The fix removes the identified source-code mismatch; genuine missing authentication records still require individual reconciliation.
