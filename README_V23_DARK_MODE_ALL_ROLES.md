# MindTrack V23 — system-wide dark-mode contrast

## What changed
- Replaces the V22 screen contrast rules in `src/mindtrack-darkmode-visibility-v22.css` (same filename/import, so V22.1 is superseded). Uses a dedicated important cascade layer so older feature-specific important rules cannot split foreground/background pairs.
- Common palette covers shared controls and the audited pale surfaces in existing CSS: student, counselor, teaching, non-teaching, super admin, public/auth pages, badges, alerts, forms, tables, calendars, dialogs, referral, assessment, transfer, walk-in and analytics. Semantic statuses retain differentiated colors. Text inherits the nearest paired surface. Hover/selected/focus/disabled states are explicit; color transitions are immediate in dark mode while transform/shadow motion remains.
- Adds stable class hooks to existing inline-background counseling schedule/session, idle dialog and notification counter elements. No changes to events, data access, permissions or counseling logic.
- Updates PWA shell/runtime cache names so deployed assets refresh; existing API cache exclusion remains.
- Retains previous V22 print cascade and unchanged light-mode rules.

## Validation performed
- `npm test`: 293 passed, 0 failed (289 existing tests plus 4 V23 structural checks).
- Chromium computed-style fixture checks: 1,126 dark-mode text/control checks across five role scopes and public fixtures at 1366px and 390px widths. Lowest sampled ratio 7.00:1; 18 additional hover/focus/disabled checks passed; 1,126 light-mode computed-style comparisons and 108 print comparisons matched baseline.
- TypeScript JSX parser: zero syntax diagnostics for three changed JSX files. Service worker syntax check passed.
- These are component fixtures using actual CSS and representative markup, NOT authenticated end-to-end page visits. Full production build and actual mobile/PWA/deployed account testing remain required. Offline dependency install could not retrieve Vite (uncached dependency). No live Railway or MySQL access was used.

## Update existing Git repository (recommended)
Use the small V23 incremental package rather than copying the full repository. It preserves dependency upgrades and unrelated changes. Check `git status`, ensure previous V22/V22.1 work is committed (or backed up), and verify the branch. Extract the update ZIP to Downloads, then run `git apply --check` against the component patch before applying. Copy the replacement CSS only after patch preflight succeeds. If preflight fails, stop and reconcile the conflict; do not force it.

Run `npm ci`, `npm test`, and `npm run build`. Review the staged diff, commit and push to the staging branch. Confirm Railway deploys that commit, then refresh the website. For installed PWAs close/reopen after update; if necessary refresh the service worker in browser DevTools. Avoid clearing all application data unless necessary because it may sign users out.

## Browser check (optional)
`python -m pip install playwright` and `python -m playwright install chromium`, then run `python scripts/checkDarkModeV23.py`. Set CHROMIUM_EXECUTABLE if a custom Chromium installation is needed. The fixture test uses synthetic content and doesn't call the backend or expose records. It compares new CSS with the preserved V22 baseline. It is not a complete accessibility audit.

## Deployment checklist
Use synthetic/test accounts for each role. Switch light/dark, open every available feature, verify nested labels, alerts, disabled/selected/hover/focus states, password controls, calendar, assessment and referral detail modals, transfer/appointment history, notifications, and PWA install. Verify dark mode on mobile and desktop. Keep existing MySQL data and Railway credentials. OAuth/email configuration is separate from this UI update.
