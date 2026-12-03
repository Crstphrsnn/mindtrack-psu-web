# MindTrack — ALL REVISIONS CONSOLIDATED STAGING PATCH (Tagalog)

## 1. Ano ang laman?

**ISANG ZIP, hindi buong MindTrack source.** Contains: compatibility-safe installer, modified-file diffs, two new source/test modules, README, and previous patch archives for historical reference.

| Area | Consolidated update |
| --- | --- |
| Individual Inventory | Exact six status options (Pending approval, Scheduled for counseling, Rescheduled, Follow-up Counseling, For referral, Terminated) |
| Rescheduled / Follow-up | Required appointment date and time; numbered inventory session history preserved |
| Counselor Schedule | Inventory appointments shown beside existing counseling appointments; open inventory detail from Schedule |
| Super Admin | Individual Inventory Cases sidebar; college, program and status filters; read-only student information and case status; private counselor notes redacted on server |
| Reports | Aggregate Individual Inventory status counts for counselor and Super Admin |
| Dark mode | Global contrast improvements, especially metrics, chart labels and inventory cards |
| Mobile / PWA | Responsive breakpoints and 16px inputs; no need to request desktop layout manually |
| Page refresh | React Router + server SPA fallback already preserve the URL path on refresh; test every role after deployment |

Previous patches (student remarks/admin read-only, counselor transfer, referral/email/idle/gender, initial inventory) are included under `previous-patches/` as **reference archives only**. The new installer is for **the current MindTrack code where those prior patches are already installed**. Do not unzip the previous patches again on top of your updated source.

### Known limitation
Inventory appointment records use an inventory-specific session history and are displayed in Counselor Schedule. This does not yet guarantee collision checks or complete transactional synchronization with the registered-student Counseling Request workflow. Test cross-module booking conflicts in staging before production. The browser cannot force a phone browser's "Desktop site" setting. Responsive PWA layout is the supported approach.

No MySQL schema migration required for these JSON document fields. No live Railway deployment or email delivery has been verified as part of this package.

## 2. Testing results

- **167 / 167 automated Node tests passed** on the consolidated test copy.
- Installer fresh/second-pass compatibility: see actual checks before deployment.
- **Vite production build not run** in generation environment (npm dependencies unavailable). Run on your Windows PC.

## 3. Install sa VS Code (PowerShell)

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
# Back up or commit your unfinished local work first.
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_All_Revisions_Consolidated_Staging_PATCH.zip" -DestinationPath . -Force
node .\scripts\installMindTrackAllRevisions.mjs --check
```

If and only if Compatible:
```powershell
node .\scripts\installMindTrackAllRevisions.mjs --install
node .\scripts\installMindTrackAllRevisions.mjs --check
```

## 4. Test bago mag-push

```powershell
node --test .\tests\inventoryConsolidated2026.test.mjs
npm test
npm run build
git diff --check
```

Never `git add .` (old .bak, .patch and .env files may exist). After reviewing only intended changes, stage:
```powershell
git add src/App.jsx src/components/Layout.jsx src/hooks/useReportsAnalytics.js
git add src/pages/counselor/IndividualInventory.jsx src/pages/counselor/IndividualInventory.css src/services/individualInventoryService.js src/utils/inventoryStatus.mjs src/theme.css
git add server/security.js server/adminAssessmentView.js
git add tests/individualInventoryReviewPatch.test.mjs tests/inventoryConsolidated2026.test.mjs
git add scripts/installMindTrackAllRevisions.mjs assets/patches/allRevisionsOperations.json assets/patches/allRevisionsNew README_ALL_MINDTRACK_REVISIONS_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
```

Inspect staged files; then commit and push if all tests passed:
```powershell
git commit -m "Add consolidated inventory statuses, admin views, reports and responsive fixes"
git push origin fix/mindtrack-staging-issues
```

## 5. Railway Staging Checklist

1. Check health endpoint `/api/health` and ensure deployment Active.
2. Counselor: create Individual Inventory (Pending approval), schedule, reschedule, follow-up; verify new session number/history and Counselor Schedule.
3. Super Admin: verify Inventory Cases and All Colleges / All Programs / All statuses filters; inspect API responses to ensure **no** caseHistory, sessionSummary, counselorObservation, recommendations or sessionHistory.
4. Run counselor transfer check: old counselor cannot edit transferred inventory entry; new counselor can edit.
5. Reports: compare aggregate Inventory status counts; test light/dark for all user roles and numbers.
6. Refresh `/cases`, `/counseling-requests`, `/individual-inventory`, `/reports` and mobile routes. Check responsive layout in standard mobile browser and PWA home-screen mode.
7. Cross-module date/time collisions are a **staging acceptance test**, not yet proven by this patch.

**Next action:** Run `--check` and share output before installing or pushing.

---
## UPDATE v2 — Inventory New Entry dropdowns, refresh, global dark-mode contrast

This updated one-ZIP bundle contains **both** the previous consolidated revision installer and the new Inventory UI follow-up installer. It is a **patch-only ZIP**, not full project source. No private `.env` files or database records are bundled.

**Already installed the old consolidated revision patch?** Run only the NEW follow-up check and install:

```powershell
node .\scripts\installInventoryDropdownRefreshContrast.mjs --check
# Only if Compatible with pending updates:
node .\scripts\installInventoryDropdownRefreshContrast.mjs --install
node .\scripts\installInventoryDropdownRefreshContrast.mjs --check
```

**Haven't installed the old consolidated revision patch yet?** Run its own `--check` and `--install` first, then the NEW follow-up check/install. Both installers are fail-closed. Do not force a patch when `INCOMPATIBLE`. You also need the earlier Student Remarks, Transfer, Referral/Email/Idle/Gender, and Inventory patches installed, as described above.

What changed: Individual Inventory College and Course & Program dependent dropdowns, remove Intersex from *new* Sex choices (old entries retained), safe navigation on refresh/re-login, and targeted role-wide dark-mode legibility refinements. See `README_INVENTORY_DROPDOWNS_REFRESH_DARKMODE_TAGALOG.md` for exact commands, tests, `git add`, and staging verification.

Validation in isolated reconstructed staging copy: **174/174 Node tests passed**, modified JSX files parsed successfully, repeat installation returned 0 pending changes. Full Vite build and live Railway not yet verified.
