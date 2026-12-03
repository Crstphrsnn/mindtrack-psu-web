# MindTrack Counselor UI Accessibility + Hosting Continuity PATCH v8

**Baseline:** User-uploaded `mindtrack-psu-web-fix-mindtrack-staging-issues.zip` with v7 installed. This is PATCH-ONLY, not a full project. v7 installer and its payload are also bundled for convenience (no automatic installation).

## Actual problem diagnosed from 7.3-second attached video

The visible **Student → New Counseling Request** page displays **“New counseling request temporarily unavailable”** while an existing case is **Pending approval**. That is the existing **one active request at a time** rule. It is NOT proof that the Counselor's case edit button is broken. This patch adds a clickable **View My Existing Request** action without bypassing eligibility.

## Implemented

1. **Counselor-wide:** Scoped `role-counselor` accessibility rules for Counseling Requests, case cards, Walk-in Counseling, Schedule, referrals, dialogs, and actions. 44px minimum hit areas and visible keyboard focus where appropriate. Controls intentionally disabled by backend/status rules remain disabled.
2. **Counselor follow-up dialog:** Pairs a dark background with light text/inputs instead of hard-coded white surfaces with unreadable content.
3. **Student pending-request card:** 'View My Existing Request' opens My Requests while preserving the single-active-request policy.
4. **PWA shell cache v8:** New cache version; `/api/` is never cached.
5. **Hosting continuity:** See `HOSTING_CONTINUITY_PLAN_TAGALOG.md`. No code patch can guarantee access after hosting subscription expiry. Keep MySQL backups, funding, and recovery plan.

## Install in VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Counselor_Accessibility_Hosting_Continuity_PATCH_v8.zip" -DestinationPath . -Force
node .\scripts\installCounselorContinuityV8.mjs --check
```

**If INCOMPATIBLE because v7 is missing:** Verify the old baseline first, and DO NOT force overwrite.

```powershell
node .\scripts\installMobilePwaContrastV7.mjs --check
```

Only if the v7 check is **Compatible**, install v7 and re-check before v8:

```powershell
node .\scripts\installMobilePwaContrastV7.mjs --install
node .\scripts\installCounselorContinuityV8.mjs --check
```

When v8 says **Compatible**, install and verify:

```powershell
node .\scripts\installCounselorContinuityV8.mjs --install
node .\scripts\installCounselorContinuityV8.mjs --check
node --test .\tests\counselorAccessibilityContinuityV8.test.mjs
npm test
npm run build
git diff --check
```

**Stage ONLY the v8 files** (if v7 was just newly installed, also follow its README for v7 files before committing):

```powershell
git add src/App.jsx src/components/Layout.jsx src/main.jsx public/sw.js src/counselor-accessibility-v8.css
git add tests/mobilePwaContrastV7.test.mjs tests/darkGradientHistoryV6.test.mjs tests/refreshDeepLinkDarkMode.test.mjs tests/counselorAccessibilityContinuityV8.test.mjs
git add scripts/installCounselorContinuityV8.mjs assets/patches/counselorContinuityV8 HOSTING_CONTINUITY_PLAN_TAGALOG.md README_COUNSELOR_UI_HOSTING_V8_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
```

Only after tests/build pass and staged files are reviewed:

```powershell
git commit -m "Improve counselor UI accessibility and clarify active counseling requests"
git push origin fix/mindtrack-staging-issues
```

**Do not** run `git add .` or include `.env`, database files, `.bak`, or demo account directories. The patch modifies no schema or clinical records.

## Railway staging acceptance tests

1. Verify latest commit is ACTIVE and `/api/health` passes.
2. Counselor: use phone in normal mobile view; open Counseling Requests → View request, history, Edit, Close; test Schedule, Transfers, Referrals, Walk-in Counseling, Assessment Cases, User Profiles, and Reports. On dark mode, labels and student details should be readable.
3. Student: with active Pending Approval case, tap 'View My Existing Request'; verify the right case is shown. Do NOT expect New Request to become enabled while case is active.
4. For counselor read-only or terminated case, Edit/Save can legitimately remain disabled. Do not force-enable these.
5. Test touch on a *permitted* control only; if still blocked, capture the exact button, role, request status, URL, and browser Console errors. Tests in this ZIP are regression/static tests, not full browser end-to-end verification.
6. Continue PWA testing after current service worker activates; do not clear browser storage until you've saved any unsent data.

**Validation boundary:** Local tests passed in source copy; production Vite build and real-device click behavior are not confirmed in this environment. No hosting renewal or automatic backup has been configured by this patch.
