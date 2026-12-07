# MindTrack — Inventory Dropdowns, Route Refresh & Dark Mode

## Ano ang inayos?

| Feature | Bagong behavior |
| --- | --- |
| Counselor → Individual Inventory → New Entry | College dropdown based on official six-college roster |
| Course & Program | Dependent dropdown loaded from the selected college's actual program catalog; automatically resets when college changes |
| Sex | Female, Male, Prefer not to say; Intersex is not a new selection (previous database records are not deleted) |
| Page refresh | BrowserRouter already supports direct routes; protected routes now preserve the intended page when authentication needs to be renewed, and return only to an allowed internal route |
| Dark mode | Additional readable foreground/background/placeholder styling on shared workspaces, cards, form fields, report counters, inventory and nav controls |

**Baseline:** Existing local `fix/mindtrack-staging-issues` repo with prior `MindTrack_All_Revisions_Consolidated_Staging_PATCH` installed. This is a **small follow-up patch**, not the full project and not a substitute for prior patches. No database schema migration or data deletion.

## Install sa VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Inventory_Dropdowns_Refresh_DarkMode_PATCH.zip" -DestinationPath . -Force
node .\scripts\installInventoryDropdownRefreshContrast.mjs --check
```

Only when Compatible and there are pending files:

```powershell
node .\scripts\installInventoryDropdownRefreshContrast.mjs --install
node .\scripts\installInventoryDropdownRefreshContrast.mjs --check
```

If INCOMPATIBLE, STOP. Don't use `-Force` on source or change unrelated files. The installer makes `.before-inventory-ui-followup.bak` backups of modified files.

## Tests

```powershell
node --test .\tests\inventoryDropdownRefreshContrast.test.mjs
npm test
npm run build
git diff --check
```

All 174 Node automated tests passed in an isolated reconstruction at packaging time. JSX parsing passed. **Full Vite build, visual contrast audit and Railway runtime NOT verified in this environment**—run locally and confirm on staging.

## Stage only these files — no .env, backups, or old patch archives

```powershell
git add src/pages/counselor/IndividualInventory.jsx src/components/RouteGuards.jsx src/pages/auth/Login.jsx src/theme.css
git add src/utils/returnToRoute.mjs tests/inventoryDropdownRefreshContrast.test.mjs
git add scripts/installInventoryDropdownRefreshContrast.mjs assets/patches/inventoryUiFollowupOperations.json assets/patches/inventoryUiFollowupNew
 git --no-pager diff --cached --name-only
 git diff --cached --check
```

Review the staged files and ensure nothing unrelated is staged. Only then:

```powershell
git commit -m "Improve inventory dropdowns page refresh and dark mode contrast"
git push origin fix/mindtrack-staging-issues
```

## Railway staging verification

1. Ensure the latest build becomes Active and `/api/health` passes.
2. On counselor Individual Inventory New Entry, switch between CTE, CTHM, CCS and other colleges; check dependent programs and reset behavior.
3. Check new Sex dropdown (no Intersex), and confirm old records have not been erased.
4. Open `Assessment Cases`, `Referrals`, `Reports`, and `Individual Inventory` and refresh while authenticated: stay on the route. If session expired, sign in and return to requested allowed route; role permissions remain enforced.
5. Check light/dark modes across Student, Teaching, Non-teaching, Counselor, and Super Admin views on desktop and mobile. Report remaining class-specific contrast issues with screenshots.

**Security:** `.env`, database files, screenshots, passwords and backup `.bak` files must never be staged or shared.
