# MindTrack Counselor Modal v10.1 — compatible installer

**Purpose:** Fix the v10 installer error `X button: expected exactly one compatible anchor (0 found)` when local `App.jsx` uses different JSX whitespace or an equivalent X-button callback.

This is a **patch-only ZIP**. It does not include the full project and does not directly rewrite private counseling records, database, or role permissions. The original v10 visual-contrast stylesheet is included.

## Changes
- X handler recognition now uses the close-button class and supported `onClick` forms, not exact line breaks.
- Preserve the close guard that prevents request URL restoration from reopening the modal.
- Preserve unsaved-change confirmation and permissions.
- Existing v10 counselor card contrast and gradient icon styles are included.
- Still **fails safely** if the current code uses a fundamentally different close handler.

## Installation (PowerShell, in project root)

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Counselor_Modal_Contrast_Close_PATCH_v10_1.zip" -DestinationPath . -Force
node .\scripts\installCounselorModalContrastV101.mjs --check
```

If `Compatible`, install and retest:

```powershell
node .\scripts\installCounselorModalContrastV101.mjs --install
node .\scripts\installCounselorModalContrastV101.mjs --check
node --test .\tests\counselorModalContrastV101.test.mjs
npm test
npm run build
git diff --check
```

If `INCOMPATIBLE`, **STOP**. Do not use force, do not edit the installer to bypass checks. Package the current `src/App.jsx` to reconcile manually. The new installer does a dry run before any changes and leaves the source untouched on mismatch.

## Git commit (only after all checks pass)

```powershell
git add src/App.jsx src/components/Layout.jsx src/main.jsx public/sw.js
git add tests/darkGradientHistoryV6.test.mjs tests/refreshDeepLinkDarkMode.test.mjs
git add src/mindtrack-counselor-contrast-close-v10.css
git add scripts/installCounselorModalContrastV101.mjs tests/counselorModalContrastV101.test.mjs
git add README_COUNSELOR_MODAL_CONTRAST_V10_1_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
git commit -m "Reconcile counselor modal X close and contrast patch"
git push origin fix/mindtrack-staging-issues
```

**Never** use `git add .` on this working tree because it contains old `.bak` files and patches. Never commit `.env`.

## Manual staging test
1. Counselor > Counseling Requests > View Request; note student and URL `?request=...`.
2. With no changes, click X. Modal closes and request query parameter disappears.
3. Refresh and check modal stays closed.
4. Reopen, edit an unsaved counselor note, click X. Cancel should keep modal open; Confirm should close without saving.
5. Review Session History, badges, and icons in dark mode on both phone and desktop.
6. Ensure latest Railway deployment passes `/api/health`.

**Scope caveat:** Tested against the available uploaded source, not yet your current local modified App.jsx. A successful local `--check`, tests, and live staging check are still required.
