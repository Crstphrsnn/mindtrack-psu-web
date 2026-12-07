# MindTrack v10 — Counselor UI / Counseling modal fix

**Target:** Counselor screens sa lahat ng colleges. Hindi buong project. Preserves API, DB, roles, confidential notes, and counseling records.

## Ano ang inaayos
- Dark navy counseling session history cards with bright readable student/session text.
- Pale pills and secondary/close buttons use dark navy ink; filled primary buttons keep white ink.
- Blue-gradient Lucide icons on dark Counselor navigation/cards, with dark-blue icons on pale controls.
- Counseling modal X close: clears selected modal and URL (`?request=`), prevents auto-reopen while URL navigation catches up.
- Unsaved edits still require explicit confirmation.
- Service-worker cache version increments to v10 to reduce stale UI.

## Install — VS Code PowerShell
```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Counselor_Modal_Contrast_Close_PATCH_v10.zip" -DestinationPath . -Force
node .\scripts\installCounselorModalContrastV10.mjs --check
```
If Compatible, run:
```powershell
node .\scripts\installCounselorModalContrastV10.mjs --install
node .\scripts\installCounselorModalContrastV10.mjs --check
node --test .\tests\counselorModalContrastV10.test.mjs
npm test
npm run build
git diff --check
```
If INCOMPATIBLE, stop, do not force or overwrite `src/App.jsx`. Send current file for merge.

## Git staging after tests
```powershell
git add src/App.jsx src/components/Layout.jsx src/main.jsx public/sw.js tests/darkGradientHistoryV6.test.mjs tests/refreshDeepLinkDarkMode.test.mjs
git add src/mindtrack-counselor-contrast-close-v10.css
git add scripts/installCounselorModalContrastV10.mjs tests/counselorModalContrastV10.test.mjs README_COUNSELOR_MODAL_CONTRAST_V10_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
git commit -m "Fix counselor modal close and dark UI icons and buttons"
git push origin fix/mindtrack-staging-issues
```
**Huwag `git add .`** — maraming local `.bak`/patch files, at huwag isama ang `.env`.

## Railway staging checklist
- Counselor (any college) > Counseling Requests > View Request > Session History: read names and dates in dark mode.
- Click X when no edits: closes, `?request=` disappears, does not reopen. Test twice and after refresh.
- Edit a counselor note and click X: confirmation appears; Cancel stays open; Confirm discards.
- Status and pale buttons have dark navy text; primary blue buttons white text.
- Counselor sidebar and card icons gradient blue; on pale controls dark blue.
- Check other counselor screens and light mode; mobile tap targets should be at least 44px.
- If installed PWA has stale CSS, fully close/reopen; avoid clearing site data if there are unsaved entries.

**Testing note:** Unit checks and installer tests are not equivalent to live Railway / actual browser UI checks.

### Additional pale-surface contrast
Intentionally light badges, selected calendar mini-badges, and session counters now use **dark navy text**. Dark cards keep light text. This avoids the white-on-white issue in the shared screenshots without overriding semantic error/success status colors.
