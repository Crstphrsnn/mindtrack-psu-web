# MindTrack v12 — User Profiles Dark Mode Readability Fix

**Patch lang, hindi buong project.** Para sa light text na nawawala sa light/pale panels sa Counselor at authorized User Profiles. Hindi ina-adjust ang working light theme.

## Nilalaman

- `src/mindtrack-profile-contrast-v12.css` — dark-only stylesheet na may high-contrast pairings.
- `scripts/installUserProfileContrastV12.mjs` — additive installer: magdadagdag lang ng isang import sa `src/main.jsx`.
- `tests/userProfileContrastV12.test.mjs` — targeted checks.

## Mga na-target

- Psychological Assessment History: WHO-5, PHQ-9, GAD-7, DASS score chips
- Counselor remark light box at monitoring priority row
- Transfer documentation notice para sa former assigned counselor
- Assigned Counselor, College/Office, Transferred at account approval badges
- Counseling history at schedule cards sa User Profiles modal

**Security:** Walang pagbabago sa MySQL records, mga API, Super Admin read-only permissions o confidential counselor notes. CSS lamang. Light mode ay hindi binago.

## Install

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_UserProfile_Dark_Contrast_PATCH_v12.zip" -DestinationPath . -Force
node .\scripts\installUserProfileContrastV12.mjs --check
```

Kapag `Compatible`, ituloy:

```powershell
node .\scripts\installUserProfileContrastV12.mjs --install
node .\scripts\installUserProfileContrastV12.mjs --check
node --test .\tests\userProfileContrastV12.test.mjs
npm test
npm run build
git diff --check
```

Kung `INCOMPATIBLE`, **huwag pilitin**. I-send ang output at `src/main.jsx` para sa safe reconciliation.

## Git

Pagkatapos pumasa ang tests at build:

```powershell
git add src/main.jsx src/mindtrack-profile-contrast-v12.css
git add scripts/installUserProfileContrastV12.mjs tests/userProfileContrastV12.test.mjs README_USER_PROFILE_CONTRAST_V12_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
git commit -m "Fix user profile dark mode readability in assessment and transfer panels"
git push origin fix/mindtrack-staging-issues
```

Huwag `git add .`, at huwag i-stage ang `.env` o `.bak`.

## Railway staging verification

1. Sign in bilang Counselor > User Profiles > View Profile.
2. I-on ang Dark Mode, at tingnan ang header badges, Documentation access, Assessment History scores, counselor remarks, Counseling Schedule at Previous Sessions.
3. I-compare sa Light Mode: parehong readable, parehong records, walang permission change.
4. I-test gamit ang isang currently assigned at isang previously transferred student.
5. Kung lumang styles pa rin, i-reload ang page / update installed PWA cache. May existing service worker updates na kailangan i-verify sa actual browser.

**Status:** Local static/automated checks lang ang sakop; full browser at Railway visual confirmation kailangan pagkatapos ma-deploy.
