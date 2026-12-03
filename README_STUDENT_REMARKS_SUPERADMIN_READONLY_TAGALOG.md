# MindTrack — Student Counseling Remarks + Super Admin Read-Only + College Rename

**Staging patch / installer only. Hindi buong MindTrack project.**

Tested against the uploaded **MindTrack.zip** (branch `fix/mindtrack-staging-issues`, checked 2026-11-21).

## Ano ang binabago?

1. **Student > Counseling > My Requests:** student-facing counselor remarks at status per initial request / session at follow-ups (`1`, `1.1`, `1.2`); may “No counselor remarks posted” kung wala. Hindi kasama ang confidential counselor notes.
2. **Super Admin > Assessment Cases:** makikita ang scores/severity at read-only status, pero hindi raw assessment answers/private remarks. Assigned counselor lang ang puwedeng mag-edit ng assessment case status/remarks.
3. **Super Admin > Counseling Requests:** read-only status at student-facing counselor remarks; walang edit/save para sa Super Admin. Backend rejects unauthorized writes, kabilang sa follow-up sessions at scheduling.
4. **Super Admin > User Profiles:** read-only. Hindi makikita ang private counseling notes (initial and follow-up), pati legacy private notes embedded in records. Back-end API also denies access to `counselingNotes`, `sessionNotes`, and private `referralNotes`.
5. **Super Admin > Teaching/Non-teaching referrals:** read-only. Assigned counselor lang ang magpapalit ng status/remarks.
6. **Registration:** `College of Tourism and Hospitality Management` ang bagong label. Existing data and counselor assignments na gumagamit ng `College of Hospitality and Tourism Management` ay recognized through aliases, pati sa account approval, notifications, referrals, at staging demo plan.
7. **Transfer workflow:** allowed lang ang narrowly verified reassignment through an approved counselor transfer. Hindi ito general permission para mag-edit ng profiles o counseling statuses.

**Existing account approve/reject workflow:** manatiling available sa Super Admin dahil separate registration-approval flow ito, hindi profile edit.

## Installation: VS Code / PowerShell (Windows)

**1.** Bago mag-apply, i-check ang branch at working changes. I-commit/stash/backup muna ang sarili mong unfinished changes.

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status --short
```

Expected branch: `fix/mindtrack-staging-issues`. Kung iba ang branch o mas bagong source version, huwag piliting i-install; tignan muna ang `--check` output.

**2.** I-extract ang patch ZIP **sa project root** (ang folder na may `package.json`). Ang laman nito ay installer, patch operations, tests, at itong guide. Walang buong `src/` o `server/` replacement.

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Student_Remarks_SuperAdmin_ReadOnly_Staging_PATCH.zip" -DestinationPath . -Force
```

**3.** Dry-run muna. Walang source file na babaguhin ang `--check`.

```powershell
node .\scripts\installSessionRemarksAdminReadOnly.mjs --check
```

Expected for this exact uploaded version:

`Compatible. 15 existing file(s) to update, 1 new server module.`

Kung **Not compatible**, STOP. Hindi automatic na babaguhin ang source sa failed check. Huwag mag-force; i-send ang output kasama ang `git status --short` para ma-review ang code drift.

**4.** Kapag compatible, install:

```powershell
node .\scripts\installSessionRemarksAdminReadOnly.mjs --install
node .\scripts\installSessionRemarksAdminReadOnly.mjs --check
```

Expected sa ikalawang check: `Compatible. 0 existing file(s) to update, existing module already present.`

Gumagawa ang installer ng `.before-admin-readonly.bak` backup **para sa existing 15 source files**. Huwag isama sa Git commit ang `.bak` files; itago muna hanggang matapos ang verification. Walang automatic MySQL migration at walang data reset.

**5.** Test at build:

```powershell
node --test .\tests\sessionAdminReadOnly.test.mjs
npm test
npm run build
git diff --check
git status --short
```

Kung may missing dependency/native binding, i-run ang `npm ci` sa Windows project folder at ulitin ang `npm run build`. Ang full Vite production build ay **hindi na-verify** sa Linux test container dahil Windows-native ang optional `rolldown` dependencies sa uploaded archive; kailangang i-test sa mismong Windows machine bago staging deployment.

**6.** Kung pasado at na-review ang diffs, i-stage ang specific source/patch files lamang (walang `.bak`):

```powershell
git add src/App.jsx src/components/UserProfileFullScreen.jsx src/config/collegeRoster.js src/pages/auth/Register.jsx src/utils/collegeCounselorStudentAccess.mjs
git add src/services/assessmentCaseService.js src/services/counselingService.js src/services/followupSessionService.js src/services/profileService.js src/services/referralService.js src/services/sessionService.js
git add server/app.js server/security.js server/incomingCounselorNotifications.js server/adminAssessmentView.js
git add scripts/stagingCollegeDemoPlan.mjs scripts/installSessionRemarksAdminReadOnly.mjs
git add assets/patches/adminAssessmentView.js assets/patches/operations.json tests/sessionAdminReadOnly.test.mjs README_STUDENT_REMARKS_SUPERADMIN_READONLY_TAGALOG.md

git diff --cached --check
git diff --cached --stat
git commit -m "Add student session remarks and Super Admin read-only restrictions"
git push origin HEAD
```

## Staging manual checks (4 accounts)

- **Student:** create a counseling request; counselor updates initial remarks; student sees correct initial session remarks. Add two follow-ups and verify distinct remarks/status for Session 1.1 and 1.2. Student cannot see case history/private counselor observations.
- **Assigned counselor:** can finalize an assessment, update counseling requests, save private notes and student-facing remarks, handle follow-ups and referrals.
- **Super Admin:** can read assessment score/severity, counseling statuses, public counselor remarks and referrals; cannot save statuses, remarks, delete user profiles, or open private counseling/session/referral notes. Developer-tools/direct unauthorized API edits should yield a permission-denied response.
- **Registration and transfer:** new college label appears; existing old-name counselor assignment still works; duplicate active counselors with different spellings are rejected; approval/rejection and correctly approved transfer still work.

## Verification actually performed on an isolated copy

- `--check` before install: **Compatible** (15 source files + 1 new server module)
- `--install`: **successful**
- `--check` after install: **Compatible**, 0 existing files to update
- `npm test`: **134 passed, 0 failed**
- TypeScript JSX parser: **0 syntax errors** for `src/App.jsx`, `src/components/UserProfileFullScreen.jsx`, and `src/pages/auth/Register.jsx`
- **NOT verified:** end-to-end staging login, actual MySQL data, actual web browser workflow, and full Vite build on Windows. These must be checked before deployment.

## Safe scope / data

The patch modifies application source and creates `server/adminAssessmentView.js` on install. It does **not** ship `.env`, `node_modules`, `.git`, a database dump, or a full project archive. No database migration is required. Counselor remarks visible to students are the **student-facing counselorRemarks/remarks fields only**, not private counseling notes.
