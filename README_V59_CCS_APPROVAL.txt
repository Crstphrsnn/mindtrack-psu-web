MindTrack V59 - Counselor approval routing correction (V58 base)

The V55 demo replacement treated referrals like student-owned cases. Staff
referrers do not have an assigned counselor; valid referrals could therefore
block the replacement. V59 checks referral target college routing instead.
A finalized, reviewed assessment for a different current counselor is
preserved in place, not transferred. Actual active conflicts remain blocked
and report aggregate counts by collection; no clinical data is displayed.
The one-active-counselor rule, verified seeded demo identity, admin
confirmation, transaction rollback, original notes and author IDs remain.
No database reset or migration. V56 email and V57/V58 UI remain unchanged.

Use V58 baseline, clean staging branch fix/mindtrack-staging-issues.
Create a local backup branch, then git apply --check MindTrack_V59_From_V58.patch
and git apply the same patch only if the check passes. Run npm ci, npm test,
npm run build, git diff --check, review files, commit and push staging branch.
Back up staging database before testing counselor handover.
On staging, use Super Admin Accounts, approve the verified CCS counselor,
confirm replacement of the seeded demo counselor. Only this demo account
is retired. A genuine assignment conflict remains blocked for review.
If blocked, note the aggregate error. Optional staging-only read-only audit:
railway ssh --service mindtrack-psu-web
node scripts/checkCounselorReplacementV59.mjs
exit
Share aggregate counts only. The audit does not write records, print names,
notes or emails, or replace the final approval checks.
The 16 orphan profiles warning is a separate issue; do not recreate by name.
Tests: 411 automated tests passed (4 additional). No live MySQL or browser
validation was run; production build unavailable because Vite is not installed.
