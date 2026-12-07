# MindTrack Counselor User Profiles — Registered PSU Students Only

**What this fixes:** In the six-college staging seeder, each counselor received a separate `MindTrack Demo Student (COLLEGE)` account. The counselor's User Profiles list was correctly showing assigned students, including that synthetic demo. You requested that only **real registered PSU student accounts** show there (as with real users in CCS).

**Behavior**
- Counselor > User Profiles: show approved, active, same-college, assigned **student** profiles with an `@psu.edu.ph` registration email.
- Hide seeded `@mindtrack.test` students from this particular User Profiles list, across all 6 colleges.
- Retain synthetic demo student accounts in the database for staging assessment/counseling testing; these accounts are not deleted.
- Super Admin > User Profiles stays unchanged.
- Counselor permissions to student test cases are not tightened: existing case workflows can still use demo profiles as authorized by current policy.
- This is a **code change**, not a MySQL migration or re-seeding operation.

## Install

Open VS Code PowerShell in `C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined`:

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status --short
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Registered_Students_Only_Fix.zip" -DestinationPath . -Force
node scripts/installRegisteredStudentsOnly.mjs --check
```

If `Compatible`:

```powershell
node scripts/installRegisteredStudentsOnly.mjs --install
node --test tests/registeredStudentsOnly.test.mjs
npm test
npm run build
git diff --check
git add src/utils/collegeCounselorStudentAccess.mjs src/services/profileService.js src/App.jsx scripts/installRegisteredStudentsOnly.mjs tests/registeredStudentsOnly.test.mjs
git commit -m "Show only registered PSU students in counselor user profiles"
git push origin HEAD
```

Never add `.env`, `.bak`, or private keys to Git. Deploy only the staging branch, inspect the latest commit in Railway Deployments. Test with all six counselor demo accounts. If no **real approved PSU student** is assigned in that college, 0 results is expected.

The code only checks a profile's `email`, `role`, `department`, and `assignedCounselorId` from existing profile records. An existing student record missing those data may not show; inspect the stored profile rather than modifying it blindly.
