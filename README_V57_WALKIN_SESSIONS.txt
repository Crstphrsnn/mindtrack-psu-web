MindTrack V57 — Walk-in counseling session numbering and read-only termination
Base: V56 (all V55 fixes and V56 approval email retained).

What changed:
- Each walk-in case displays Session 1, 1.1, 1.2, etc. Stored numerical identifiers and event history are retained. Reschedule/termination events belonging to the same session are consolidated in the display, with the last known appointment preserved in history.
- Each session expands to Request Details, Counselor Review and the four Private Counseling Notes fields. Historical documentation is read-only. New follow-up drafts start with blank remarks and notes; save current notes before scheduling the next follow-up. A changed follow-up appointment creates a new session under the existing workflow; choose Rescheduled to change an existing session's appointment.
- Final remarks and notes may be saved with Terminated. After successful termination, the status, schedule, remarks, documentation and history are locked by server authorization. Authorized counselors may still correct student details for verified linking; new consultations require a new case. The student sees only permitted remarks, never private notes.
- Old sessions with no separately saved historical notes are labeled as such. No fabricated backfill. If a legacy case has no history, the known current case state and notes are preserved when a new follow-up is created.
- Existing online counseling numbering is unchanged. No SQL migration or database reset needed.

Update (PowerShell, existing Git repo on fix/mindtrack-staging-issues):
  git status
  git branch --show-current
  git log -3 --oneline
  git branch backup-before-v57
Choose exactly ONE patch: MindTrack_V57_From_V56.patch if already on V56; MindTrack_V57_From_V55.patch if still on V55. Never apply both.
  $update = "$HOME\Downloads\MindTrack_V57_Update"
  Expand-Archive "$HOME\Downloads\MindTrack_V57_WalkIn_Sessions_Update.zip" $update -Force
  $patch = "$update\MindTrack_V57_From_V56.patch" # change filename if still on V55
  git apply --check "$patch"
  git apply "$patch"
  git diff --check
  npm ci
  npm test
  npm run build
Only after all commands succeed and changes are reviewed:
  git add .
  git commit -m "V57: Fix walk-in session numbering and lock terminated documentation"
  git push origin fix/mindtrack-staging-issues
  railway deployment list
If patch check fails, STOP. Do not force apply, reset database or overwrite live credentials.

Validation: 403 automated tests passed (395 previous + 8 new); three earlier tests updated to match new read-only behavior and UI labels. Modified JSX syntax checked with TypeScript transpile parser and JS/MJS with Node. Production build not verified: Vite dependency was unavailable in offline cache. Live MySQL, actual browser and email delivery not tested. Back up staging DB and test using synthetic records before using real counseling accounts. Test initial note, next follow-up independent note, reschedule without new number, termination and denial of edits, linked student permissions and retained V56 approval email. Do not use real clinical notes as test data.
