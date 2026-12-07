# MindTrack — Global Dark Mode Contrast PATCH v9

**Patch-only, para sa kasalukuyang MindTrack staging code.** HINDI buong project.

## Bakit ito ang fix?

May light text sa ilang white cards. May dark-mode theme na, pero `CounselorTransfers.css` at schedule/calendar rules na mas specific at may hard-coded light backgrounds. Ang patch na ito ay bagong CSS file para magkapareha ang dark surface at readable text. Hindi ginagalaw ang counseling data at permissions.

## Files sa ZIP

- `src/mindtrack-dark-contrast-v9.css` — dark-theme rules: counselor transfers, schedule/calendar, assessments, student profile/monitoring, cases, referrals/history, forms and status pills.
- `scripts/installDarkContrastV9.mjs` — adds one CSS import to `src/main.jsx` after existing CSS imports; creates a backup.
- `tests/darkContrastV9.test.mjs` — regression checks.

Walang `.env`, credentials, database, SQL migration, o existing `src/App.jsx` replacement.

## Install sa VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Global_DarkMode_Contrast_PATCH_v9.zip" -DestinationPath . -Force
node .\scripts\installDarkContrastV9.mjs --check
```

Kapag `Compatible`, saka:

```powershell
node .\scripts\installDarkContrastV9.mjs --install
node .\scripts\installDarkContrastV9.mjs --check
node --test .\tests\darkContrastV9.test.mjs
npm test
npm run build
git diff --check
```

Kung `INCOMPATIBLE`, huwag piliting mag-install. Kung `ALREADY INSTALLED`, hindi na kailangang ulitin.

## Git staging — exact files lang

```powershell
git add src/main.jsx src/mindtrack-dark-contrast-v9.css
git add scripts/installDarkContrastV9.mjs tests/darkContrastV9.test.mjs
git add README_DARK_CONTRAST_V9_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
```

Kapag passed tests/build at tama ang naka-stage:

```powershell
git commit -m "Fix global MindTrack dark mode contrast across roles and calendar"
git push origin fix/mindtrack-staging-issues
```

**Huwag `git add .`**. Huwag isama ang `.env`, `.bak`, local passwords, o lumang patches.

## Railway verification

Pagkatapos mag-deploy sa staging at pumasa ang `/api/health`, bisitahin sa dark mode ang:

1. Counselor Transfers: New Request, Manage Requests, dropdowns, stats, badges.
2. Counselor Schedule: month title, date labels, disabled dates, holidays, legend.
3. Counselor Counseling Requests, Assessment Cases, User Profiles, Referrals, Walk-in Counseling.
4. Student Profile/Vacant Time, Assessment, Monitoring, Counseling.
5. Super Admin, Teaching at Non-teaching forms/tables/dialogs.
6. Light mode: tiyaking walang unexpected color changes.

Ang patch na ito ay **visual contrast only** at hindi binabago kung allowed/disabled ang buttons, booking/status validation, o role permissions. Kung may control na hindi clickable, i-check ang API response at click behavior nang hiwalay.

Kung PWA pa ring lumang CSS ang nagpapakita, mag-reload online o i-restart ang installed PWA pagkatapos ng deployment; huwag basta mag-clear ng site data kung may unsaved entries.
