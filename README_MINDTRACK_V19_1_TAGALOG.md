# MindTrack Combined Workflows — PATCH v19.1 (installer compatibility repair)

**Purpose:** Fix v19 installer’s overlapping sequential replacements. Patch is based on the latest `MindTrack_Current_V19_Check.zip` provided and earlier source snapshot for two additional files not included in the uploaded current ZIP. It does not require a new database or delete any existing records.

## Features included

1. Walk-in Counseling → auto-link approved, email-verified student accounts on matching PSU institutional email or unique student number. Active records: My Requests and block additional counseling request at API level; Terminated: History. No linking by name alone.
2. One-click Close: prevent stale URL state from reopening Assessment, Counseling History, Profile, and Walk-in modals.
3. Rejected registrations hidden from default Super Admin Accounts/User Profiles lists; audit toggle reveals them, no deletion.
4. Super Admin session history: initial session and follow-ups (1.1, 1.2, …), **status and counselor remarks only**. Server projection hides private notes.
5. Includes optional missing v18 reports modules, without overwriting existing versions.

## Safe installation — VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Combined_Workflows_PATCH_v19_1_COMPATIBLE.zip" -DestinationPath . -Force
node .\scripts\installMindTrackCombinedV19_1.mjs --check
# Continue ONLY if COMPATIBLE
node .\scripts\installMindTrackCombinedV19_1.mjs --install
node .\scripts\installMindTrackCombinedV19_1.mjs --check
node --test .\tests\mindTrackCombinedV19.test.mjs
npm test
npm run build
git diff --check
git status -sb
```

**Do not run the old `installMindTrackCombinedV19.mjs --install` after v19.1.** It has an ordering bug. The v19.1 installer reads all old anchors from the *same untouched snapshot*, applies them from back to front, and refuses to modify any code on incompatibility. Repeating v19.1 `--check` after installation reports `ALREADY INSTALLED`.

## Verification limitations

- Automated targeted checks and syntax checks run against reconstructed source from the uploaded `MindTrack_Current_V19_Check.zip`, plus the earlier project snapshot for `IndividualInventory.jsx` and `adminAssessmentView.js` that were omitted from that upload. If either file has changed locally, `--check` may still report a conflict rather than overwriting it.
- Real MySQL concurrency, registration linking, browser modal X click, and Railway deploy are **not verified** until tested on your staging database.
- The older v17 modal tests and PWA v7 cache tests may fail due to mismatched older expectations; never change a working feature just to silence a stale test.
- This patch does not automatically stage, commit, or push to GitHub. Review staged files; never include `.env`, database files, or backup files.
