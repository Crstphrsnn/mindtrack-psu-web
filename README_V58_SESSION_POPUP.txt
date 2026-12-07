MINDTRACK V58 — WALK-IN SESSION DETAILS POPUP
Base: MindTrack V57 (includes V56 account approval email).

WHAT CHANGED
- Walk-in session cards now open a separate native modal instead of an inline accordion.
- The session popup has an always-visible X button, a Back to Session History button,
  and native Escape/backdrop dismissal. The case dialog stays open and its scroll
  position/focus is preserved when returning to the selected card.
- Session details use their own scroll area and adapt to desktop/mobile and light/dark themes.
- The selection is resolved using the current case ID and session key. No new private
  records are fetched or copied to another user. Super Admin access remains unchanged.
- Session numbering, status, session-specific remarks/private notes, read-only protection,
  existing database, and V56 approval email behavior are unchanged.
- PWA cache identifiers are updated to V58.

UPDATE EXISTING V57 REPOSITORY (PowerShell)
1. Confirm current branch and a clean working tree with git status and git log -3 --oneline.
2. Confirm that you are on fix/mindtrack-staging-issues and V57 is committed.
3. Extract this update ZIP to Downloads\MindTrack_V58_Update.
4. git branch "backup-before-v58-$(Get-Date -Format yyyyMMdd-HHmmss)"
5. $patch = "$HOME\Downloads\MindTrack_V58_Update\MindTrack_V58_From_V57.patch"
6. git apply --check "$patch"
   STOP if the patch is incompatible. Do not apply over older versions or force it.
7. git apply "$patch"
8. git diff --check; git status
9. npm ci; npm test; npm run build (run separately, stop on any error).
10. Review files, commit V58 and push to fix/mindtrack-staging-issues.
11. Confirm Railway staging deployment SUCCESS and the deployed commit.
12. Hard refresh the site, then test with a synthetic counselor case before real use.

VALIDATION
- 407/407 node automated tests passed. Four new source/behavior contract tests.
- One existing V55 test updated to expect a popup trigger rather than an accordion.
- TypeScript JSX transpile syntax check passed; git diff --check passed.
- Chromium isolated HTML/CSS native-dialog fixture: desktop light and mobile dark
  tested X, Escape, Back, independent scrolling and focus/scroll return.
- Full Vite production build and real React/Railway end-to-end tests were NOT run:
  npm dependencies unavailable in offline environment (vite package not cached).
- No backend or DB modifications. Do not reset the database.

STAGING ACCEPTANCE TEST
Open Walk-in Counseling > View Details > Session 1. Scroll down the popup, close
with X; confirm the case dialog remains open at the same position. Open Session 1.1;
verify notes/remarks belong to that session; close using Escape and Back button.
Repeat on mobile and dark mode. Verify terminated sessions remain read-only and
Super Admin cannot access private notes. Verify active session Edit Entry still works.
