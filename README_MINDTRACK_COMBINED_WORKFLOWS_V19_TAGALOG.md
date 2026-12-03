# MindTrack Combined Workflows — PATCH v19

**Source reference:** most recent uploaded `mindtrack-psu-web-fix-mindtrack-staging-issues (1).zip`, not an assumed live GitHub state. No database migration; existing records are preserved.

## Ano ang inayos?

1. **Walk-in → Student Account:** On verified **student account approval**, and again when the approved student opens Counseling Requests / History, the backend safely matches existing manual `individualInventory` records by PSU institutional email or unique student number (never by name alone). If both identifiers are stored, both must match. Ambiguous number-only matching is refused. `studentId` is linked without deleting or rewriting original case details. A **Terminated** linked case appears in **History**; an active linked case appears in **My Requests**. A student cannot submit a fresh online counseling request while an active matching walk-in case exists; **the server enforces the restriction**, not only the browser. Transferred student/counselor assignment rules remain in force.
2. **Single-click Close:** Prevent stale deep-link URLs from reopening Assessment, User Profile, Walk-in details/editor, and Counseling History dialogs after the first click. The existing Counseling Request modal closing guard remains.
3. **Rejected accounts:** Hide rejected registrations by default on Super Admin Accounts and User Profiles pages, with a `Show rejected registrations (audit history)` checkbox. The server retains the rejected account record for audit and blocks its login.
4. **Super Admin session history:** The read-only Counseling Request session history loads Session 1 plus 1.1, 1.2, etc. The session-specific preview displays **status and student-facing counselor remarks only**. The server applies a strict allowlist; Super Admin receives no private counseling narrative or `sessionNotes` data.
5. **V18 Railway missing-import repair:** Includes an optional copy of `src/hooks/useReportsAnalyticsV18.js` and `server/reportAnalyticsV18.mjs` if absent. If already present, the installer preserves the existing version. **Does not install all of v18**, so check that v18 was otherwise installed correctly.

## Install

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Combined_Workflows_PATCH_v19.zip" -DestinationPath . -Force
node .\scripts\installMindTrackCombinedV19.mjs --check
node .\scripts\installMindTrackCombinedV19.mjs --install
node --test .\tests\mindTrackCombinedV19.test.mjs
npm test
npm run build
git diff --check
git status -sb
```

If `INCOMPATIBLE`, stop; the local source has changed since the uploaded ZIP. No source files should be modified by the installer in that case.

## Testing and privacy

- Targeted unit/source tests: **10/10 passed** on the uploaded source snapshot. Also tested existing read-only security suite (26/26 passed in combined run).
- Full suite may have **pre-existing failures** in the baseline (v7 PWA cache assertion vs service-worker v10 and old v10 X-handler test). The isolated source snapshot also required its root `index.html` to be included for legacy tests.
- React JSX parses with the available TypeScript parser; the **full Vite production build was not verified** in this environment due unavailable native Rolldown dependency. Run `npm run build` locally before GitHub push.
- MySQL approval/link and concurrency behavior need staging integration tests with real records; do not declare production-ready based solely on source tests.

## Important manual QA

1. Counselor creates a walk-in case with a valid student number/email before registration. Student registers, verifies PSU email, is approved: linked walk-in record appears. With status active, student sees it under My Requests and **cannot** create new request. When Terminated, it moves to History, and student can request again.
2. Conflicting number/email or duplicated student-number-only matches must **not** auto-link.
3. Super Admin rejects a test account: disappears from default active list but appears when the audit checkbox is enabled. No account data deleted.
4. Super Admin opens counseling history then Session 1: follow-ups 1.1, 1.2 etc appear, with statuses and counselor remarks only; no edit or private notes.
5. First click on X/Close closes the modal; refresh/reopening a deliberate deep link still works.

**Do not run `git add .`** without first reviewing untracked .env/backup files. This package does not auto-push to GitHub.
