# MindTrack — Approved Counselor Transfer: CCS → CIT

**Staging PATCH ONLY.** Hindi buong project at walang DB backup/credentials.

## Prerequisite

Dapat naka-install muna ang `MindTrack_Student_Remarks_SuperAdmin_ReadOnly_Staging_PATCH.zip` at `node scripts/installSessionRemarksAdminReadOnly.mjs --check` ay `0 existing file(s)`.

## Ano ang inayos?

| Feature | Result |
|---|---|
| Approved transfer CCS → CIT | Server-side single MySQL transaction for profile, all existing assessment/counseling cases, future sessions and active booking slots |
| CIT User Profiles | Authorized cross-college transferred student visible, including approved staging demo student |
| CIT Cases & Schedule | New assigned counselor can update cases and sees transferred bookings |
| CCS history | Old cases readable only; all update requests blocked on backend |
| CCS Schedule | Upcoming bookings removed after successful reconciliation |
| Confidential notes | Old counselor cannot access counselor private notes; new assigned counselor can |
| Approved transfers before this patch | CIT → Transfers → History → **Sync approved transfer / Repair schedule** |
| Schedule collision | Clear 409 conflict; MySQL rolls back whole approval so no partial move |

**Note:** The student's registered college and program do not change. The counselor assignment changes (CCS to CIT). The previous counselor sees only cases that already existed at transfer time, not future cases. Past completed session counselor attribution remains unchanged.

## Install sa VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status --short
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Approved_Transfer_CCS_CIT_Staging_PATCH.zip" -DestinationPath . -Force
node .\scripts\installApprovedTransferFix.mjs --check
# If Compatible and pending files exist:
node .\scripts\installApprovedTransferFix.mjs --install
node .\scripts\installApprovedTransferFix.mjs --check
```

If `--check` says incompatible, **stop** and send the output. Installer makes `.before-transfer-fix.bak` files; do not commit those.

## Tests

```powershell
node --test .\tests\approvedTransferOwnership.test.mjs
npm test
npm run build
git diff --check
git status --short
```

Developer isolation test: **141/141 Node tests passed**; Vite build needs to run on your Windows PC (ZIP has Windows binaries; current tool uses Linux).

## Suggested explicit Git staging after tests

```powershell
git add server/app.js server/security.js server/adminAssessmentView.js server/transferApproval.mjs
git add src/App.jsx src/components/UserProfileFullScreen.jsx src/hooks/useRows.js
git add src/services/transferService.js src/services/profileService.js src/utils/collegeCounselorStudentAccess.mjs
git add src/pages/counselor/CounselorTransfers.jsx
git add tests/approvedTransferOwnership.test.mjs tests/sessionAdminReadOnly.test.mjs tests/registeredStudentsOnly.test.mjs
git add scripts/installApprovedTransferFix.mjs assets/patches/approvedTransferOperations.json assets/patches/approvedTransferNew README_APPROVED_TRANSFER_CCS_CIT_TAGALOG.md
git diff --cached --check
git diff --cached --stat
git commit -m "Fix cross-college counselor transfer ownership and schedule reconciliation"
git push origin HEAD
```

**Do not `git add .`** (there may be `.bak`, `.env`, and old temporary patches). Review any unrelated pre-existing changes before commit.

## Railway staging: repair an already Approved transfer

1. Log in as receiving counselor **CIT** → **Transfers** → **History**.
2. Locate student in Approved history, click **Sync approved transfer / Repair schedule** once.
3. Confirm the success result. If there is a time conflict, arrange a free CIT slot and retry after the conflict is resolved. The server does not partially move any records.
4. Log in as CIT: student should be in User Profiles; historical cases and upcoming schedule appear; updates succeed.
5. Log in as CCS: old cases visible as read-only, no private notes; upcoming session no longer on CCS Schedule. New cases must not appear on CCS history.
6. Student checks My Requests and the correct counselor. Test direct API writes as CCS (should reject unauthorized updates).

There is **no new database schema migration** and existing counseling records are not deleted. Actual Railway/MySQL behavior still needs live staging verification.
