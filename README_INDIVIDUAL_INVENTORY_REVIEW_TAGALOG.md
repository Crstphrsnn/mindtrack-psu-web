# MindTrack — Individual Inventory & Panel Feedback (Staging PATCH)

**PATCH ONLY.** Hindi ito buong MindTrack source, hindi nagbabago ng `.env`, MySQL credentials, o lumang counseling records. Gamitin sa `fix/mindtrack-staging-issues` branch **kapag installed na** ang Student Remarks / Admin Read-Only, Approved Transfer, at Referral Email Idle Gender patches. Batayan: uploaded MindTrack.zip + three prior staging patches. Naipapakita ng `--check` kung tugma sa actual local source mo; fail-closed kung hindi.

## 1. Ano ang inayos?

| Feature | Behavior |
|---|---|
| Counselor → Individual Inventory | Counselor-only sidebar item at protected route |
| New Entry | Personal information, emergency contact, case history, counseling session summary, counselor observations, recommendations |
| My Entries | Program filtering, search, sort by name/date, View Details at Edit Entry |
| Linked student | Optional link sa registered assigned student; kapag na-transfer, current assigned counselor lang ang makakabasa/makakapag-edit ng linked inventory record |
| Standalone inventory | Manual inventory entries owned by original counselor, hindi accessible sa ibang roles |
| Teaching/Non-teaching Referral | Wala na ang Recommendation field sa referral slip; counselor notes ang may Recommendations sa ilalim ng counselor remarks |
| Referral Management | Search, status at college/office filtering para sa counselor at Super Admin |
| Referral save | Success modal after successful staff submission o counselor referral update |
| Reports / Dark Mode | Improved high-contrast numbers and labels, including counselor/super admin report charts |
| Mobile/PWA | Responsive refinements; normal phone-width layout, without relying on the browser's Desktop Site option |

**Hindi kasama ang permanent Super Admin deletion:** Salungat ito sa naunang approved Super Admin read-only design at sa clinical record retention/privacy. Walang bagong delete endpoint at walang records na buburahin. Kung kailangan ang removal, gumamit muna ng hiwalay na audited archive workflow with an approved retention policy. 

**Walang bagong MySQL table migration:** Ginagamit ng Individual Inventory ang existing `documents` table, with new `individualInventory` collection and backend authorization. Sensitive fields are restricted to the currently assigned counselor, not the Super Admin, teaching/non-teaching users, or student.

## 2. Install sa VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb

Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Individual_Inventory_Review_Staging_PATCH.zip" -DestinationPath . -Force

node .\scripts\installIndividualInventoryReview.mjs --check
```

Kapag `Compatible` at may pending files, saka lang:

```powershell
node .\scripts\installIndividualInventoryReview.mjs --install
node .\scripts\installIndividualInventoryReview.mjs --check
```

Expected fresh compatible copy: **6 existing files to update, 4 new files to create**. Second check: 0 + 0. Huwag ulitin kapag incompatible.

## 3. Tests / build

```powershell
node --test .\tests\individualInventoryReviewPatch.test.mjs
npm test
npm run build
git diff --check
```

Automated tests: **162/162 passed** in isolated test copy. JSX parsing verified with TypeScript parser. **Full production Vite build and live Railway/MySQL integration have NOT been verified in this environment.** `npm run build` must pass on your Windows PC before deployment.

## 4. Git staging (no `.bak` / `.env`)

```powershell
git add server/security.js src/App.jsx src/components/Layout.jsx src/hooks/useRows.js src/services/referralService.js src/styles.css
git add src/pages/counselor/IndividualInventory.jsx src/pages/counselor/IndividualInventory.css src/services/individualInventoryService.js
git add tests/individualInventoryReviewPatch.test.mjs scripts/installIndividualInventoryReview.mjs
git add assets/patches/individualInventoryReviewOperations.json assets/patches/individualInventoryReviewNew README_INDIVIDUAL_INVENTORY_REVIEW_TAGALOG.md

git --no-pager diff --cached --name-only
git diff --cached --check
```

**Review** staged files. Never use `git add .` if backup patches and secrets are present. Kapag tests/build passed, use:

```powershell
git commit -m "Add counselor individual inventory and panel review improvements"
git push origin fix/mindtrack-staging-issues
```

## 5. Railway staging manual tests

1. Counselor: New Entry manual + linked registered student → save → My Entries; program filter, name search, sorting, view/edit.
2. Cross-college transfer: if linked student transfers CCS to CIT, CIT counselor can view/edit; former CCS counselor must not see the private inventory content. Existing assessment/counseling historical read-only rules remain.
3. Teaching/Non-teaching: referral submission form has no Recommendation field; Nature dropdown and Reason for Referral remain; upon success a modal appears.
4. Counselor: Referrals → select → Counselor remarks, then Recommendations and other private notes; verify save button and permissions.
5. Counselor and Super Admin: Referral filters by name/status/college.
6. Reports: check numbers and labels under light/dark mode. Values should not be black on dark backgrounds.
7. Mobile: test Chrome/Safari without Desktop Site mode; check sidebar, tables, forms, modals. **No website can force browser Desktop Site preference.** Responsive styling is the correct solution.
8. Do not push to production until security and actual MySQL behavior are verified.
