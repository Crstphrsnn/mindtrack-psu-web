# MindTrack V27 — Account list and Walk-in Counseling interaction update

Base: V26.1 (V25 + V26 approval UI + V26.1 reject-button compatibility).

- Accounts and User Profiles now share a responsive list layout: identity, role, status, verification note and existing department/program details on the left; View Profile (where the existing role permits it) and paired Approve/Reject actions on the right. Accounts also retains email. Transferred status is retained in User Profiles. All role guards and account operation handlers remain unchanged. Approved accounts have no approval/rejection controls; unverified pending accounts cannot be approved.
- The refresh control is now a noninteractive informational label. Admin lists reload on focus, profile/counseling changes, and every 30 seconds while the page is visible. The timer is cleared on unmount.
- Walk-in details-to-edit transition suppresses stale detail route restoration; successful save suppresses stale editor restoration. Successful create/update opens an accessible native confirmation dialog; failed saves keep the editor and display the error instead. Save controls prevent switching tabs while saving.
- PWA cache key updated. No database migration, provider credentials, or backend changes.

## Install
Use the V26.1-to-V27 patch on a clean Git repository at V26.1. `git apply --check` before `git apply`. Run `npm test` and `npm run build`, review staged files, then commit and push the existing branch. Do not overwrite the entire repository from the full ZIP if you have newer dependency/security changes.

## Validation and remaining checks
322 Node tests pass (includes 4 new source-level regression checks). Representative synthetic account rows with the shipped stylesheets were tested in Chromium at 360, 430, 768 and 1100px in both themes. All 56 button contrast/layout checks passed (minimum 5.52:1), and 8 native-dialog open/close checks passed. These are component fixtures, not a deployed authenticated workflow test. Production build requires installed npm dependencies; test a real authorized counselor's Walk-in Edit Entry, save success and failure, refresh restoration, and both admin pages after deployment. The user-list layout change does not change which roles can open a profile.
