# MindTrack — Student Session Remarks, Super Admin Read-only, College Name Fix

**For Railway STAGING first.** This ZIP includes a source-aware installer, backend permission protections, an assessment score-only API projection, and automated tests. It does **not** execute MySQL changes or deploy to Railway.

## Behavior

1. **Student → Counseling → My Requests** — for every scheduled/active/terminated consultation, students can see **Session 1** and all follow-ups (**1.1, 1.2, ...**) with date/time, status, and **student-facing Counselor Remarks / Instructions** saved for each session. The initial session uses `consultations.counselorRemarks`, follow-ups use `counselingSessions.counselorRemarks` or the legacy `remarks`. If none was saved, students see an explicit empty message. **Private counseling notes (`counselingNotes`, `sessionNotes`) are never put in student history.** Only remarks intended for student viewing should be entered into the counselor remarks field.
2. **Super Admin → Assessment Cases** — the UI shows only basic identity, history dates, numeric scores, and severity. No raw answers or notes. `/api/docs/query` and `/api/docs/get` also redact assessment data **on the server** for Super Admin. The assigned counselor retains detailed case access and write permissions.
3. **Super Admin → Counseling Requests** — can inspect records but not edit status, session remarks, private notes, schedules or delete cases. Buttons hidden/disabled and server access policy rejects direct API writes.
4. **Super Admin → Referrals** — read only, including server-side write denial. Teaching and Non-teaching can still submit, and the assigned counselor can still review/update.
5. **Registration** — changes the visible college name from `College of Hospitality and Tourism Management` to `College of Tourism and Hospitality Management`. Historic records **retain their original stored text** but are treated as the same college for student-counselor assignment, registration matching, referral routing, and counselor profile lists. No database rewrite is performed. Duplicate active counselor assignment under the two names is also prevented on activation.
6. **Transfer feature** and existing notifications are not removed. The package does not create new notifications for historic records.

## Step 1 — Branch and backup

Open Windows PowerShell in the project:

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status --short
```

Proceed only if on `fix/mindtrack-staging-issues`. If there are tracked changes, commit or stash them first. Do not run against `main` or production.

## Step 2 — Extract and check

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Student_Remarks_SuperAdmin_ReadOnly_Staging.zip" -DestinationPath . -Force
node .\scripts\installSessionRemarksAdminReadOnly.mjs --check
```

If it prints **Compatible**, install:

```powershell
node .\scripts\installSessionRemarksAdminReadOnly.mjs --install
```

Backups will be saved as `.before-admin-readonly.bak` next to affected files. Do **not** commit backups.

If `--check` reports **Not compatible**, stop and send the output. Do not overwrite files manually.

## Step 3 — Run tests and build locally

```powershell
node --check .\server\app.js
node --check .\server\security.js
node --test .\tests\sessionAdminReadOnly.test.mjs
npm test
npm run build
git diff --check
```

All commands must pass before pushing. This package was verified against a reconstructed source snapshot with all earlier installer patches applied; your local branch is the final compatibility authority.

## Step 4 — Commit / push the staging branch

```powershell
git add src/App.jsx src/config/collegeRoster.js src/pages/auth/Register.jsx src/services/sessionService.js src/services/referralService.js src/utils/collegeCounselorStudentAccess.mjs

git add server/app.js server/security.js server/incomingCounselorNotifications.js server/adminAssessmentView.js

git add scripts/installSessionRemarksAdminReadOnly.mjs assets/patches/operations.json assets/patches/adminAssessmentView.js tests/sessionAdminReadOnly.test.mjs README_STUDENT_REMARKS_ADMIN_READONLY_TAGALOG.md

git commit -m "Show student session remarks and make Super Admin case views read-only"
git push origin HEAD
```

**Never** use `git add .` if your directory contains passwords, backups, CSV account directories or private information.

## Step 5 — Railway STAGING end-to-end tests

Confirm the deployed service follows the staging branch and that the newest commit is marked SUCCESS. Then:

- **Student demo**: open Counseling → My Requests. Counselor sets Session 1 status and remarks, student refreshes and sees Session 1 remarks. Book Session 1.1 and save new remarks; student sees both **separately**, including when earlier session is locked. No private case history, session summary or observation is displayed.
- **Counselor**: verify it can still save status/remarks for assigned students and receive notifications for new requests/referrals.
- **Super Admin**: Assessment Cases only shows scores/severity; no editable status, no item responses. Counseling Requests has no working Edit/Save buttons. Referrals are view-only. Direct unauthorized API writes should receive **HTTP 403**.
- **Registration**: dropdown displays `College of Tourism and Hospitality Management`, students can choose existing active counselor previously stored under the old name; referred students/staff from renamed college are routed to the same assigned counselor.
- Verify transfers and registration for other five colleges have not regressed.

There is **no database migration** in this patch. Existing data stays intact. Do not assume deployment or acceptance tests were run automatically.
