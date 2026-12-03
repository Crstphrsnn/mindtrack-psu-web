# MindTrack PATCH v18 — Reports Analytics Aggregation

**Purpose:** Fix blank/incomplete Super Admin and Guidance Counselor analytics even though assessment, counseling, and referral records exist. This is a targeted PATCH, **not full source**.

## Ano ang problema?

`src/hooks/useReportsAnalytics.js` previously emitted only `Status` groups for assessment and counseling, and limited referral groupings. The updated Reports page actually requires `college`, `program`, `userType`, and `sex` breakdowns for assessment and counseling; plus `status`, `urgency`, `month`, `yearLevel`, `college`, `program`, and `ageGroup` for referrals. The mismatch caused empty charts and statuses that looked inconsistent. The old hook also fetched individual case rows to aggregate in the browser.

## Ano ang inayos?

- Adds **GET `/api/reports/analytics`** authenticated server-side endpoint that returns counts/grouped labels only. No raw assessment answers, confidential notes, narrative reasons, messages, student names, or record IDs go to the browser report.
- Server enforces approved **super_admin** / **counselor** roles from the authenticated session. Counselor rows follow the existing server-side `authDocAccess` policy; historical transferred-out cases are not counted as the current counseling/assessment caseload.
- Assessment: priority/severity by college/office, academic program, user type, and sex.
- Counseling: count requests and currently **Scheduled for counseling / Schedule for counseling / Rescheduled** by those same dimensions; pending requests with a date are not falsely counted as scheduled.
- Referrals: status, urgency, Philippines-local month, year level, college, program, and age group. Legacy missing values are labeled **Not specified** instead of disappearing.
- Transfers and Walk-in Counseling aggregate summaries are preserved.
- Adds a new report hook with refresh on focus, visibility change, 30-second interval, and MindTrack record-change events. Changes only the Reports hook import in `src/App.jsx`, leaving the old hook intact as a fallback.
- No writes to existing records or database migration.

## Installation (VS Code PowerShell)

Extract ZIP **into your project root**, not a nested patch folder:

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Reports_Analytics_FIX_PATCH_v18.zip" -DestinationPath . -Force
node .\scripts\installReportsAnalyticsV18.mjs --check
```

If `Compatible`:

```powershell
node .\scripts\installReportsAnalyticsV18.mjs --install
node --test .\tests\reportsAnalyticsV18.test.mjs
npm test
npm run build
git diff --check
```

**If INCOMPATIBLE:** do not force-install. Share the check output and your current `server/app.js` report route area and Reports import line from `src/App.jsx` so the patch can be reconciled without erasing newer changes.

**To commit only the intended files, after review:**

```powershell
git add server/app.js server/reportAnalyticsV18.mjs server/reportsAnalyticsV18.route.txt
git add src/App.jsx src/hooks/useReportsAnalyticsV18.js
git add scripts/installReportsAnalyticsV18.mjs tests/reportsAnalyticsV18.test.mjs README_REPORTS_ANALYTICS_V18_TAGALOG.md
git diff --cached --name-only
git diff --cached --check
git commit -m "Fix reports analytics grouping and secure server aggregates v18"
git push origin fix/mindtrack-staging-issues
```

Never `git add .` blindly if you have `.env` and `.bak` files. Check your branch first.

## How to verify on Railway staging

1. Wait for `Active` deployment and verify `/api/health`.
2. Log in as Super Admin. Open Reports → Assessment Cases / Counseling / Referrals. Verify all existing authorized records appear under college/program/user type etc. For 8 existing referrals, the sum of referral urgency categories should equal 8 (including `Not specified` if older records lack urgency).
3. Login as a counselor. Verify counts reflect current assigned students and referrals authorized for that counselor; they should **not** include other counselors' cases or transferred-out active caseloads.
4. In DevTools → Network, open `/api/reports/analytics`: response must contain `report` grouped counts only, and `Cache-Control: no-store, private`. Never share session cookies, passwords, or confidential patient case data.
5. Create/update an authorized test record and verify automatic refresh on returning to Reports or within 30 seconds while the tab is active.

## Testing / limitations

- On source snapshot `mindtrack-psu-web-fix-mindtrack-staging-issues (1).zip`, `node --test tests/reportsAnalyticsV18.test.mjs`: **6/6 passed**.
- Whole-source `npm test`: **245 passed, 2 failed**; the same two failures already occurred **in unmodified baseline**: stale v7 PWA cache test (current service worker uses v10) and existing counselor modal X-handler test. These failures are not repaired by v18.
- Linux build was not verified because the user's uploaded Windows `node_modules` snapshot lacks the Linux-native rolldown dependency. `npm run build` needs to pass on the developer's Windows machine with normal dependencies before deployment.
- No real authenticated production/staging DB access was available in this verification. Final record totals and authorization behavior must be checked on Railway staging.
- Rows are read with the same 10,000-document-per-collection bound as the existing `/api/docs/query` endpoint; if a collection exceeds this size, backend pagination/SQL aggregation should be added.

**Important:** Keep real counseling notes counselor-only. No change to Super Admin read-only permissions. Do not use sample data to make charts look populated.
