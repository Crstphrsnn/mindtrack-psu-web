MindTrack V36 — Transfer decline reason and exact assessment notices
Base: MindTrack V35. Do not apply to a different version without checking.

PowerShell (from repository):
  git status --short
  git apply --check "<extracted path>\MindTrack_V36_From_V35.patch"
  git apply "<extracted path>\MindTrack_V36_From_V35.patch"
  npm test
  npm run build
Review git diff before staging/committing. Expected 346 tests passed.

Changes: required decline reason (3–1000 characters, existing limit), native dialog,
participant-visible history reason and derived Declined label (stored Cancelled status unchanged),
server reason validation, exact assessment disclaimer and post-submission reminder,
scoped light/dark styles and cache version. No schema migration needed.
V35 notifications and existing assessment submission safety notice are retained.
Legacy declines lacking a reason are not rewritten; show unavailable reason if receiver identity is known.
Build was blocked here by missing Vite dependency. Test authenticated two-counselor workflow and assessment submission after deployment.
