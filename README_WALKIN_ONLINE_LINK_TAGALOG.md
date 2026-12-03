# MindTrack — Walk-in to Online Counseling Session Link (Consolidated PATCH v4)

## Ano ang bagong feature?

Scenario: Nag-walk-in muna ang student para sa Session 1 at may manual Walk-in Counseling entry ang counselor. Pagkatapos, nag-register ang student gamit ang verified PSU email at nag-request ng counseling online. Sa **Counselor → Counseling Requests → Review**, automatic na magsa-suggest ang system ng possible matching walk-in record gamit ang **exact student number** o **verified PSU institutional email**. Counselor ang pipindot ng **Verify & Link Walk-in** pagkatapos i-check ang pagkakakilanlan. Kapag linked na, lalabas ang earlier walk-in history sa online request at may **View counselor record** button — hindi na maghahalungkat sa Walk-in Counseling page.

- In **Walk-in Counseling → New Entry**, may `Student Number` at `Institutional Email` na fields. Para sa existing manual record, piliin ang **Edit Entry** at idagdag ang missing identifier bago i-review ang online request.
- Walang automatic link kapag name-only ang match, maraming account na pareho ang student number, may conflicting number at email, o magkaiba ang assigned counselor.
- Hindi bina-bago ang existing numbered online sessions, counseling request statuses, o follow-up record IDs. Ang Walk-in history ay **additional earlier context**, hindi duplicate na appointment.
- Server lang ang puwedeng mag-link ng `studentId`; bawal ang arbitrary generic document write. Only current verified/approved counselor/student assignments are eligible.
- Server-side previews contain status/dates only, never private counselor observations, case history, recommendations, student contact fields, email, or notes. Student at Super Admin cannot access the linking endpoint.
- Historical manual walk-ins can be linked only when the creator counselor is the currently assigned counselor. For counselor transfers, already-linked records follow existing assignment protections. Cross-counselor manual history reconciliation needs its own authorized workflow.

## Install sa VS Code / PowerShell

**Pre-requisite:** Already installed and tested ang **MindTrack All Revisions Consolidated PATCH v3**. Kung hindi pa, nasa ZIP din ang previous installers; sundan muna ang kanilang READMEs at compatibility checks. Huwag i-extract ang previous-patches archives nang sabay-sabay.

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git status -sb
git branch --show-current
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_All_Revisions_Consolidated_Staging_PATCH_v4.zip" -DestinationPath . -Force
node .\scripts\installWalkInOnlineLink.mjs --check
```

Kapag **Compatible**, saka:

```powershell
node .\scripts\installWalkInOnlineLink.mjs --install
node .\scripts\installWalkInOnlineLink.mjs --check
node --test .\tests\walkInOnlineLinking.test.mjs
npm test
npm run build
git diff --check
```

Kung `INCOMPATIBLE`, huwag i-install: may ibang version o uncommitted edits. Walang binago sa DB schema at hindi binubura ang existing sessions.

## GitHub staging push — relevant files lang

```powershell
git add server/app.js server/security.js server/walkInIdentity.mjs
git add src/App.jsx src/pages/counselor/IndividualInventory.jsx src/services/individualInventoryService.js src/components/WalkInCounselingHistory.jsx
git add tests/walkInOnlineLinking.test.mjs scripts/installWalkInOnlineLink.mjs
git add assets/patches/walkInLinkOperations.json assets/patches/walkInLinkNew README_WALKIN_ONLINE_LINK_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
```

**Huwag i-add ang `.env`, `.bak`, at `previous-patches/`.** Kung passed ang tests at intended changes lang ang staged:

```powershell
git commit -m "Link verified walk-in counseling history to online requests"
git push origin fix/mindtrack-staging-issues
```

## Railway staging verification

1. Confirm Railway Deployment ACTIVE at `/api/health` passed.
2. Counselor creates manual Walk-in entry with student number or PSU institutional email; save a genuine dated session.
3. Student signs up with matching verified email/number and after approval submits online Counseling Request.
4. Assigned counselor opens that request: matching prior Walk-in appears. Click **Verify & Link Walk-in**; reopen request to confirm persisted history and **View counselor record**.
5. Check mismatched IDs, duplicate numbers, former CCS counselor, unrelated user role, and Super Admin: must not gain linking or private notes access.
6. Check existing follow-up sessions still work and old session numbers unchanged.

## Testing performed

- **187/187 automated Node tests passed** on reconstructed staging source (includes **8 new walk-in linking tests**).
- `node --check` succeeded for backend/ESM service files.
- Installer fresh-install and repeat-install checks performed on isolated copy.
- **Not verified yet:** Vite build (dependencies absent in test container), live Railway/MySQL integration, browser UX with real users.
