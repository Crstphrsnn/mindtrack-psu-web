# MindTrack V21 — Walk-in Counseling status update

Base: MindTrack_V20_Updated_Full.zip (consolidated email and two PDF fixes). This update is scoped to the Walk-in Counseling / Individual Inventory form and its shared client/server validation. Other counseling, account approval, transfer, assessment, notification, and email workflows are unchanged.

## Exact selectable statuses

1. Rescheduled
2. Follow-up Counseling
3. For referral
4. Terminated

Pending approval and Scheduled for counseling are no longer choices for creating or editing Walk-in Counseling entries, or in the walk-in status filter. New forms have a required blank placeholder instead of automatically choosing a clinical status. The backend rejects the removed statuses on new/edited walk-in entries, including stale client requests. Rescheduled and Follow-up Counseling still require appointment date and time. A follow-up can be the first recorded visit in MindTrack (session 1); subsequent changed follow-ups increment the recorded session number. No appointment date is required for For referral or Terminated.

## Existing data

No migration or deletion is performed. Previously stored statuses, session history and appointments remain readable. Existing legacy cases still appear under All statuses, and any outstanding legacy appointments keep their existing scheduling behavior. When editing a legacy case, the counselor must explicitly choose one of the four current statuses before saving. No clinical outcome is inferred or automatically changed. Online Counseling Requests and other modules retain their own status lists. The PWA service worker cache version is bumped to help devices load the new code.

## Run locally (PowerShell)

Extract the ZIP into a separate directory and open the MindTrack_V21 folder in VSCodium. Use the existing local MySQL setup and private .env values; see README_FINAL_UPDATE_V20_TAGALOG.md. Do not commit .env or overwrite newer files blindly.

```
npm ci
npm test
npm run build
npm run dev:full
```

Test as an authorized counselor: open Walk-in Counseling → New Entry and Edit Entry; check exactly four choices, test a valid appointment, and test a previously saved legacy record. Check that Terminated releases the linked walk-in request block only when no other active case exists. Check that regular online Counseling Requests still have their own original statuses.

## Verification status

289 of 289 automated tests passed on the packaged source (4 new focused tests). JavaScript syntax checks for changed server/shared/worker modules passed. Vite build could not run here because dependencies were not installed (`vite: not found`). Actual browser, live MySQL, and Railway email delivery were not tested. The prior V20 email recovery remains present and still requires valid Gmail or authorized Brevo credentials in Railway. This package contains no live database or .env. The code is based on the provided V20 archive, not the current GitHub checkout.
