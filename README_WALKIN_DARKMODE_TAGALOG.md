# MindTrack — Walk-in Counseling + Global Dark Mode Contrast (PATCH v3)

**Para sa staging branch** `fix/mindtrack-staging-issues` at installed **Consolidated PATCH v2** baseline. Patch only: walang project ZIP, MySQL dump, o environment secrets.

## Ano ang inayos?

| Feature | Expected behavior |
| --- | --- |
| Counselor sidebar / page | **Walk-in Counseling** (dating Individual Inventory) |
| Super Admin sidebar / page | **Walk-in Counseling Cases** (read-only student information + counseling status only) |
| New Entry screen | **New Walk-in Counseling Entry** |
| Reports | Walk-in Counseling tab, aggregate report at case counts |
| Dark mode — ALL roles | Pale/white labels, body text, cards, report numbers, navigation, inputs and placeholders |
| Existing rules | Preserved status badges/alerts, print black-on-white, private counselor notes, routes, API collection and records |

**Hindi nirename** ang `/individual-inventory` route, code module filenames, o `individualInventory` database collection para hindi mawalan ng existing data. Ang change ay display labels + contrast CSS lang.

## Install sa VS Code / Windows PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_All_Revisions_Consolidated_Staging_PATCH_v3.zip" -DestinationPath . -Force
node .\scripts\installWalkInContrast.mjs --check
```

**Kapag Compatible** at may pending updates:

```powershell
node .\scripts\installWalkInContrast.mjs --install
node .\scripts\installWalkInContrast.mjs --check
```

Kung INCOMPATIBLE, tigil muna. May source differences sa local code at hindi mag-o-overwrite ang installer. Bawat modified source file ay may `.before-walkin-contrast.bak` local backup.

## Tests bago mag-push

```powershell
node --test .\tests\walkInDarkContrast.test.mjs
npm test
npm run build
git diff --check
```

## Git staging — intentional files lang

```powershell
git add src/App.jsx src/components/Layout.jsx src/pages/counselor/IndividualInventory.jsx src/theme.css
git add tests/individualInventoryReviewPatch.test.mjs tests/inventoryConsolidated2026.test.mjs tests/walkInDarkContrast.test.mjs
git add scripts/installWalkInContrast.mjs assets/patches/walkInContrastOperations.json assets/patches/walkInContrastNew
 git add README_WALKIN_DARKMODE_TAGALOG.md

git --no-pager diff --cached --name-only
git diff --cached --check
```

**Review muna** kung sakaling may ibang changes na na-stage. Iwasan ang `git add .`, `.env`, `.bak`, old patch files, at Git secrets. Pag passed na:

```powershell
git commit -m "Rename individual inventory to walk-in counseling and improve dark mode text contrast"
git push origin fix/mindtrack-staging-issues
```

## Railway staging verification

Railway → staging → mindtrack-psu-web → Deployments. Check `/api/health`. Test dark and light modes for Student, Teaching, Non-teaching, Counselor and Super Admin, especially assessment cases, counseling requests, referrals, Walk-in Counseling, reports, registration, and mobile/PWA. Test direct links and refresh; check that admin cannot see confidential counseling notes.

**Test evidence from isolated code:** 179/179 automated Node tests passed (includes five new tests). Theme CSS parsed successfully. Full Vite production build and visual/browser checks are **not verified here**; run on Windows before pushing.
