MindTrack V55 — Counselor Approval, Walk-in Session Details, Profile Schedule
Base: MindTrack_V54_Full_Source.zip (includes the V54 Counselor Remarks update).

1. Counselor approval
- The database's one-active-counselor-per-college rule is preserved.
- When a verified PSU counselor conflicts with an exact seeded synthetic counselor
  (counselor@mindtrack.test or the supported college-specific .test accounts),
  the Super Admin receives a replacement confirmation. Cancel makes no changes.
- Confirm only after the office authorizes the handover and you have a backup.
  The transaction disables the old demo sign-in, revokes its sessions, makes its
  directory assignment inactive, and transfers its current assigned profiles,
  associated cases and relevant appointment reservations to the new counselor.
  Existing case notes, historical session authors, user IDs and account records
  are retained. Manual walk-in cases retain their original author and receive a
  server-owned assigned counselor. No counseling records are deleted.
- Active real counselors, ambiguous identities, unresolved pending transfers,
  inconsistent active assignments or conflicting reservations are not overridden.
  A legacy demo using a real PSU address is intentionally not automatically
  replaced. Do not rename or delete an account to bypass the restriction.
- The separate orphan-profile warning (profiles without authentication accounts)
  is retained. Those records require independent identity reconciliation.

2. Walk-in counseling session history
- Click an entry, then click any Session History card. It expands in place to show
  Request Details, Counselor Review and Private Counseling Notes. One card at a
  time can be open. Older events are read-only.
- The server now saves session documentation snapshots on authorized saves.
  New notes update the current event; prior snapshots stay intact when another
  event is added. A legacy record may have only current case-level documentation;
  the UI explicitly reports unavailable older notes instead of inventing them.
- Student and Super Admin projections continue to exclude private snapshots.

3. Counseling Schedule in User Profiles
- Includes existing online request dates, latest scheduled/rescheduled follow-up
  and linked walk-in appointments. Old reschedule events are not duplicated as
  appointments. Terminated cases are excluded from the active profile schedule.
- If a manual walk-in does not appear, verify the student's exact institutional
  email or student number and link it using the existing workflow. Never match
  by name only. A refresh occurs after counseling/inventory changes or focus.
- PWA cache versions are bumped so updated frontend assets can be refreshed.

TESTING
- npm test: 389/389 passed (382 baseline tests, including one ownership assertion
  updated to cover server-owned handover; 7 new tests).
- Node syntax checks and TypeScript JSX parser: passed for changed code.
- Production build not verified: npm dependencies could not be fetched in the
  packaging environment; npm run build reported vite not found.
- No live MySQL, Railway deployment, real counselor sign-in, or browser UI test
  was performed. The ZIP does not contain credentials or a live database.

APPLY UPDATE (from the existing clean V54 Git repository, not V53):
  git status
  git apply --check MindTrack_V55_From_V54.patch
  git apply MindTrack_V55_From_V54.patch
  git diff --check
  npm ci
  npm test
  npm run build

Use the full-source ZIP for a separate local test copy, or apply the patch to the
existing repository. Do not apply both. Keep the existing .env and Railway MySQL
variables. Do not seed, reset, drop or reinitialize the live database. No schema
migration is required. Back up the database and test on an isolated copy before
committing and deploying. The real approval action changes the database only
when an authorized administrator confirms it in the deployed application.

MANUAL ACCEPTANCE CHECKS (use fictional records in isolated staging):
- Approve a verified real counselor in an empty college; approve with a seeded
  demo conflict; cancel and retry; verify that an active real counselor remains
  protected. Verify old demo sign-in is denied only after confirmed replacement.
- Confirm all previously assigned users, open cases and booked times remain.
- Open a walk-in entry with two follow-ups, expand Session 1 and Session 2,
  compare their independent notes, then reschedule and confirm history persists.
- Open User Profiles > Counseling Schedule; verify both online and linked
  walk-in current appointments. Reschedule, add follow-up, then terminate and
  check the schedule no longer lists the terminated appointment.
- Verify a Super Admin, student and unrelated counselor cannot see private notes.
- Test dark/light mode, desktop/mobile, refresh, and PWA installed mode.
