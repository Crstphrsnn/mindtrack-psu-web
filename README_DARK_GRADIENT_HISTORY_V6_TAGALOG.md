# MindTrack PATCH v6 — Dark Mode at Counseling History Refresh

**PATCH only** (hindi buong MindTrack project). Pre-requisite: installed na ang Consolidated PATCH v5. Ang script ay tatanggap lang ng tested v5 source o already-installed v6 source; kung may ibang source changes, **INCOMPATIBLE** at walang source na binabago.

## Ano ang inayos?

| Lugar | Behavior |
|---|---|
| Dark-mode Counseling Requests | Ang student cards at history rows ay dark navy na, kaya hindi white-on-white ang pangalan at details |
| Dark-mode text | Maliwanag na light blue ang body text; gradient blue ang malalaking headings, para readable ang small text |
| Status/count indicators | Readable ang Pending count pill at dark-mode details |
| Counseling History dialog | Kapag bukas ang `View history` at nag-refresh sa parehong route, mare-restore ang pop-up mula sa authorized session ID |
| View Session | Puwedeng buksan ang session nang hindi nawawala ang history context; kapag sinara ang session, visible ulit ang history popup |
| PWA | New shell/runtime cache version para makuha ang updated styles |

**Privacy:** Opaque counseling request ID lang ang nilalagay sa URL (`?history=...`); wala ang student name, private notes, assessment answers, o counseling remarks. Backend permissions pa rin ang basehan ng restoration. Kapag disabled ang access o wala nang authorized record, hindi dapat magbukas ang history.

## Install sa VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
```

I-save o i-backup muna ang unfinished modifications. Huwag i-extract ang ZIP sa loob ng `.git` o `node_modules`.

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_DarkMode_Gradient_History_Refresh_PATCH_v6.zip" -DestinationPath . -Force
node .\scripts\installDarkGradientHistoryV6.mjs --check
```

Only when **Compatible**:

```powershell
node .\scripts\installDarkGradientHistoryV6.mjs --install
node .\scripts\installDarkGradientHistoryV6.mjs --check
```

Second check should say `Already installed. No pending changes.` Backups are written with `.before-dark-history-v6.bak` suffix. Do not commit backups.

## Test bago i-commit

```powershell
node --test .\tests\darkGradientHistoryV6.test.mjs
npm test
npm run build
git diff --check
```

**Only if all tests/build pass**, stage exact v6 files:

```powershell
git add src/App.jsx src/theme.css public/sw.js tests/refreshDeepLinkDarkMode.test.mjs

git add tests/darkGradientHistoryV6.test.mjs scripts/installDarkGradientHistoryV6.mjs

git add assets/patches/darkGradientHistoryV6Operations.json assets/patches/darkGradientHistoryV6New

git add README_DARK_GRADIENT_HISTORY_V6_TAGALOG.md

git --no-pager diff --cached --name-only
git diff --cached --check
```

Review the staged names; **do not stage** `.env`, `.bak`, old `.patch`, or backups. Then:

```powershell
git commit -m "Fix global dark mode contrast and restore counseling history on refresh"
git push origin fix/mindtrack-staging-issues
```

## Railway staging validation

1. Verify the latest commit deployed to `mindtrack-psu-web` staging; `/api/health` passes.
2. Counselor → Counseling Requests: verify student names inside request cards remain visible in dark mode.
3. Open Counseling History → Refresh: same student history dialog should reappear.
4. From history, View session → refresh → close: session should persist on refresh and history dialog should reappear when closed.
5. Check student, counselor, teaching, non-teaching, Super Admin views and their modals, badges, tables and reports in both themes.
6. If mobile PWA still shows old CSS, reopen the browser/PWA after updated service worker becomes active. Do not clear app data unless necessary; that can sign the user out.

**Verification boundary:** automated tests cover code/URL/CSS rules, not the actual visual rendering on every device. `npm run build` and live Railway/browser validation are required. No MySQL migration.
