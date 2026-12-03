# MindTrack Mobile PWA + Dark Mode + Counseling Controls — PATCH v7

**Baseline:** the uploaded `mindtrack-psu-web-fix-mindtrack-staging-issues.zip` from November 25, 2026, with previous v6 changes. **This is an additive PATCH, not a full MindTrack ZIP.**

## Ano ang inaayos

- **Student, Counselor, Teaching, Non-teaching, Super Admin:** mobile navigation now opens as a slide-out menu. Workspace gets the full phone width without the tiny 82px permanent sidebar. Uses the same role-based links and server authorization.
- **Mobile:** normal browser/PWA responsive layout, larger touch controls, readable text, properly fitting cards and forms, horizontal scrolling for wide data tables.
- **Dark Mode:** dark background + solid light text on formerly white cards (Profile, Monitoring, Assessment, Schedule, Transfer, Counseling cards, History dialogs and select controls). Counseling dates, tabs and placeholders are now high-contrast.
- **Counseling controls:** active/inactive Student Counseling tabs are visible and touch-sized; eligible calendar days keep pointer events and 44px-class touch targets where practical. Existing disabled past/holiday dates stay disabled.
- **PWA:** updated service-worker cache name to v7-mobile to refresh the installed shell; continues to EXCLUDE `/api/` responses from caching.

**Limits:** This patch fixes UI and hit-target presentation. It does *not* change appointment eligibility, business logic or bypass disabled date rules. No MySQL migration and no modification to confidential notes. Full visual test on Railway/mobile and full Vite build must still pass before production.

## VS Code PowerShell — installation

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Mobile_PWA_DarkMode_Counseling_PATCH_v7.zip" -DestinationPath . -Force
node .\scripts\installMobilePwaContrastV7.mjs --check
```

Only if `Compatible`:

```powershell
node .\scripts\installMobilePwaContrastV7.mjs --install
node .\scripts\installMobilePwaContrastV7.mjs --check
npm test
npm run build
git diff --check
```

## Git: stage exact files only

```powershell
git add src/components/Layout.jsx src/main.jsx src/mobile-accessibility.css public/sw.js
git add tests/darkGradientHistoryV6.test.mjs tests/refreshDeepLinkDarkMode.test.mjs tests/mobilePwaContrastV7.test.mjs
git add scripts/installMobilePwaContrastV7.mjs assets/patches/mobilePwaContrastV7/manifest.json assets/patches/mobilePwaContrastV7/files
git add README_MOBILE_PWA_DARKMODE_COUNSELING_V7_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
```

Verify there is **no `.env`, `.bak`, archive, demo account directory, or unrelated file**. If all checks pass:

```powershell
git commit -m "Improve mobile PWA layout and dark mode counseling accessibility"
git push origin fix/mindtrack-staging-issues
git status -sb
```

## Test after Railway staging becomes Active

- Mobile Chrome/Safari in NORMAL mobile view (not Desktop Site): open student Counseling -> New Request, tap Mode, My Requests tab, an eligible future date, time and concern, and test without submitting a real request unless approved.
- Counselor: Counseling Requests -> View request/history, transfer cases, schedule calendar and user profiles.
- Teaching/Non-teaching: referral forms and responsive buttons.
- Super Admin: Walk-in Counseling Cases, filtering, charts and profile read-only.
- Toggle light / dark on every role and confirm text is readable on both backgrounds. Only gradient-blue headings, ordinary body text remains solid for clarity.
- Refresh a detail/history modal to confirm the previous v6 deep-link behavior. This patch does not change that logic.
- If stale CSS persists in installed PWA, close/reopen after deployment, check update status; only clear site data as a last resort (may sign out and clear local drafts).

**Build note:** npm dependencies were not available in the sandbox for a full Vite build. `npm test` passed in the supplied source but a real device/production build check remains mandatory. If any screen remains unclickable, capture exact button, role, date/status, and Console error. Do not remove permissions or force-enable disabled dates.
