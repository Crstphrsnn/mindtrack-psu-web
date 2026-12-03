# MindTrack — Referrals, Email Notifications, Idle Logout & Gender Sensitivity (Staging Patch)

**Patch lamang, hindi buong MindTrack source project.**

## Prerequisites

Ang patch na ito ay para sa iyong na-upload na MindTrack version **pagkatapos** i-install ang naunang:

1. Student Remarks / Super Admin Read-Only patch.
2. Approved Counselor Transfer / Schedule patch.

Ang installer ay **fail-closed**: kung may ibang local edits o kulang na prerequisite, magiging `INCOMPATIBLE` ang `--check` sa halip na overwrite ang code mo. I-save/commit muna ang unfinished changes at huwag piliting i-apply kapag incompatible.

## 1. Changes

| Page/feature | Behavior |
|---|---|
| Teaching/Non-teaching → Referrals | Nature of Problem dropdown: Family, Academics, Financial, Mental, Teachers, Relationship, Others |
| Others | Magpapakita ng required text field kapag Others ang pinili |
| Reason | Hiwa-ay na **Reason for Referral** para sa paliwanag (hindi duplicate ng nature category) |
| Printed Name | Auto-filled/read-only mula sa registered user's name |
| Counselor/Referrer notifications | Sa bagong referral, bagong counseling request/assessment, at counselor status changes (kasama ang referral status) may in-app notification **at** queued email |
| Email privacy | Generic alert lamang ang email, walang assessment score, severity, referral details, o counselor notes |
| Session | Default **15 minutes idle** (warning one minute before); server cookie + MySQL session expire at idle timeout; idle background polling does not extend session |
| Registration | Gender identity optional: Male, Female, Non-binary, Self-describe, Prefer not to say; self-describe text stored in private profile |

## 2. PowerShell installation (VS Code)

Buksan ang PowerShell sa tamang project folder:

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status --short
```

I-download ang `MindTrack_Referral_Emails_Idle_Gender_Staging_PATCH.zip` sa Downloads at i-extract:

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Referral_Emails_Idle_Gender_Staging_PATCH.zip" -DestinationPath . -Force
```

Compatibility check (WALANG binabago):

```powershell
node .\scripts\installReferralEmailIdleGender.mjs --check
```

Expected (fresh compatible copy):

```text
Compatible. 9 existing file(s) to update, 7 new file(s) to create.
```

Kapag compatible, saka i-install:

```powershell
node .\scripts\installReferralEmailIdleGender.mjs --install
node .\scripts\installReferralEmailIdleGender.mjs --check
```

Sa second check, expected 0 updates, 0 new files.

## 3. Automated tests and build

```powershell
node --test .\tests\referralEmailIdleGender.test.mjs
npm test
npm run build
git diff --check
git status --short
```

> Ang automated tests ay hindi substitute sa live MySQL, Gmail at Railway end-to-end testing. Sa environment na ginamit sa paggawa, hindi available ang Windows-native Vite build dependencies; i-run ang build sa Windows PC mo.

## 4. Railway staging environment

Gamitin ang **existing Gmail OAuth configuration** kung present na:

- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN`
- `GMAIL_SENDER_EMAIL`

O ang existing SMTP variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_SECURE`). Huwag lagyan ng partial Gmail setup—Gmail settings ang inuuna sa SMTP. Huwag isama ang email password o OAuth secret sa GitHub.

- `PUBLIC_BASE_URL`: live HTTPS URL ng iyong staging app (para sa sign-in link sa email).
- `MINDTRACK_EMAIL_NOTIFICATIONS_ENABLED=true` (default on, `false` to disable).
- `MINDTRACK_IDLE_MINUTES=15` (server, optional, valid 5–60).
- `VITE_MINDTRACK_IDLE_MINUTES=15` (frontend, optional, valid 5–60; must match server and re-build).

**No new MySQL schema migration.** Outbox records ay inilalagay sa existing `documents` table under an internal collection, hindi exposed sa browser docs API. May asynchronous worker na nagpapatakbo bawat ~30 seconds; kapag walang mail configuration, naka-queue ang email at hindi ise-send. Kapag may temporary send failure, retry with capped backoff. Sa crash sa gitna ng delivery, posibleng may duplicate email; in-app notification hindi duplicated dahil unique source event.

## 5. Manual verification sa Railway staging

1. Teaching at Non-teaching: sumubok ng bawat Nature of Problem choice at Others text; hiwalay na Reason for Referral; printed name auto-filled.
2. Counselor: makatanggap ng in-app notification + generic email sa bagong referral, counseling request, at assessment. Siguraduhing verified at approved ang account.
3. Staff/referrer: mag-update ng referral status bilang counselor at tiyaking may in-app notification + generic email para sa owner.
4. Student: status/schedule update mula sa counselor → in-app notification + generic email sa verified email.
5. Session: walang ginagawa 14 mins → warning; after 15 mins → logout; request with stale cookie should return 401. Test din background/standby and continue button. Browser reload/background polling must not prolong idle timeout.
6. Registration: all gender options and Prefer not to answer, Self-describe, old Male/Female records. Walang bagong schema migration at hindi binabago ang existing data.
7. Regression: Super Admin read-only, private counseling notes, transferred student access/schedule, login/verification, mobile responsiveness.

## 6. Git staging (after tests + manual review)

Huwag mag-`git add .` kung may `.bak` o unrelated changes. Exact commands:

```powershell
git add server/app.js server/incomingCounselorNotifications.js server/start.js server/statusNotificationPlan.js server/statusNotifications.js server/notificationEmailOutbox.mjs server/notificationEmailPlan.mjs

git add src/App.jsx src/context/AuthContext.jsx src/pages/auth/Register.jsx src/services/referralService.js src/components/IdleSessionGuard.jsx src/utils/referralFields.mjs src/utils/genderOptions.mjs src/utils/idlePolicy.mjs

git add tests/referralEmailIdleGender.test.mjs scripts/installReferralEmailIdleGender.mjs assets/patches/referralEmailIdleGenderOperations.json assets/patches/referralEmailIdleGenderNew README_REFERRAL_EMAIL_IDLE_GENDER_TAGALOG.md

git diff --cached --check
git diff --cached --stat
```

Kapag na-review at walang errors:

```powershell
git commit -m "Add referral categories, email alerts, idle logout, and inclusive registration"
git push origin HEAD
```

**Do not deploy to production until verified in staging.**
