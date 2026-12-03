# MindTrack PATCH v5 — Refresh Current Screen + Global Dark Mode Contrast

**PATCH ONLY:** Ito ay for the local MindTrack code na mayroon nang **MindTrack All Revisions Consolidated Staging PATCH v4**. Walang database migration, walang `.env`, at walang existing records na buburahin. Ang patch installer ay **fail-closed**: walang babaguhin kung hindi tugma ang local source.

## Ano ang inayos?

| Feature | Behavior |
|---|---|
| **Assessment Cases** | Mananatili ang currently open assessment case sa refresh. Case ID lang ang nasa `?case=` URL. Authorization pa rin sa server. |
| **Counseling Requests** | Mananatili ang currently open request sa `?request=` URL at mare-reload mula sa authorized data. |
| **User Profiles** | Reopen ang selected user profile via `?profile=` sa refresh, subject to permissions. |
| **Walk-in Counseling** | Preserve My Entries/New Entry tab, selected entry at editing page (`?entry=` / `?edit=`). Ang **unsaved form drafts ay hindi sine-save sa browser** para sa privacy. |
| **Reports** | Mananatili ang selected report tab sa refresh, kasama ang Walk-in Counseling tab. |
| **Page deep links** | Root `BrowserRouter` route ay hindi babalik sa dashboard kung valid ang session at role. Unknown/unauthorized screens remain blocked. |
| **Global Dark Mode** | High contrast pale text sa dark cards, inputs, tables, reports, history dialogs, assessment/counseling modals, profile panels, schedule and portal-rendered overlays. Semantic badges and print remain their original color semantics. |
| **PWA cache** | Bump cache v2 → v3 para ma-refresh ang shell/styles pagkatapos ng deployment. |

## Install sa VS Code / PowerShell

1. I-commit/i-backup muna ang unfinished local changes. Huwag isama ang `.env` sa commit.
2. Extract ang v5 ZIP sa MindTrack repository root (same directory na may `package.json`). Kung may ibang installer `.mjs` versions, huwag i-run yung luma para sa fix na ito.

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_All_Revisions_Consolidated_Staging_PATCH_v5.zip" -DestinationPath . -Force
node .\scripts\installRefreshDarkModeV5.mjs --check
```

Expected sa supported **v4 baseline**:

```
Compatible. 5 existing file(s) to update, 2 new file(s) to create.
```

Kapag compatible:

```powershell
node .\scripts\installRefreshDarkModeV5.mjs --install
node .\scripts\installRefreshDarkModeV5.mjs --check
```

Expected sa second check: **0 existing files, 0 new files**. Kapag `INCOMPATIBLE`, STOP muna; kailangan i-inspect ang actual local changes, huwag mag-force overwrite.

## Tests

```powershell
node --test .\tests\refreshDeepLinkDarkMode.test.mjs
npm test
npm run build
git diff --check
```

## Git staging (explicit files only)

```powershell
git add index.html public/sw.js src/App.jsx src/theme.css
git add src/pages/counselor/IndividualInventory.jsx src/utils/screenDeepLink.mjs
git add tests/refreshDeepLinkDarkMode.test.mjs
git add scripts/installRefreshDarkModeV5.mjs assets/patches/refreshDarkRouteOperations.json assets/patches/refreshDarkRouteNew
git add README_REFRESH_DARKMODE_V5_TAGALOG.md

git --no-pager diff --cached --name-only
git diff --cached --check
```

Review `git --no-pager diff --cached` kung tama lahat. Huwag `git add .` dahil maraming `.bak` at old patch archives sa local repo.

Kapag **all tests/build passed**, intended lang ang staged files, at verified ang Git remote branch:

```powershell
git commit -m "Preserve current screens on refresh and fix dark mode contrast"
git push origin fix/mindtrack-staging-issues
```

## Staging verification

Pag ACTIVE na ang Railway deployment, test as Student, Counselor, Teaching/Non-teaching, Super Admin:
- Navigate to `/cases`, open a case, refresh: same case opens; close: URL case parameter disappears.
- Navigate to `/counseling-requests`, open review, refresh: same request.
- `/user-profiles`, open user profile, refresh; authorized users only.
- `/individual-inventory`, New Entry, edit existing entry, View Details, refresh. Unsaved drafts will reset.
- `/reports`, choose a report tab then refresh.
- Dark-mode test in ALL role screens, plus portal dialogs, schedule, reports, mobile/PWA. On installed PWA, close/reopen once after update; if stale assets persist, clear site/app cache carefully without deleting important offline-only data.
- Check `/api/health` and Railway Deploy Logs. Never disable security/healthcheck just to force deploy.

**Local evidence:** 195/195 automated tests passed in reconstructed PATCH v4 source; JS/JSX parse and CSS parse passed. **NOT YET VERIFIED:** actual Railway deployment, live MySQL/auth, full Linux Vite build, and visual browser screenshots.
