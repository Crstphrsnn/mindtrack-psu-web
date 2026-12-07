# MindTrack Assessment Case v17 (targeted patch)

**Para sa Psychological Assessment Case ng Counselor lamang.**

## Bakit hindi gumana ang previous patch?

Ang v15 ay na-target ang assessment *history score chips*. Iba ang CSS class ng per-question answer boxes (`.assessment-answer-response`), kaya nanatiling pale-on-pale ang text doon.

May risk din na mag-reopen ang assessment modal dahil nire-rehydrate ito ng `?case=` deep link habang nagco-close ang dialog. Ang v17 ay may suppression guard habang kino-clear ang URL at explicit X click handler.

## Inaayos
- Dark mode: dark/navy readable text sa pale **User's answer** boxes, section heading, at functional-difficulty box.
- X button: mas malaking clickable area; click closes the dialog and prevents immediate reopening from stale `?case=`.
- Light mode / assessment scoring / backend / roles / database: walang functional changes.

## Install sa VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Assessment_PerQuestion_Close_PATCH_v17.zip" -DestinationPath . -Force
node .\scripts\installAssessmentPerQuestionCloseV17.mjs --check
node .\scripts\installAssessmentPerQuestionCloseV17.mjs --install
node --test .\tests\assessmentPerQuestionCloseV17.test.mjs
npm test
npm run build
git diff --check
```

Kung `INCOMPATIBLE`, **huwag i-force**. Ibigay ang output at current `src/App.jsx`; iba ang local version mo sa source snapshot na ginamit.

## Git (kapag pumasa lahat)

```powershell
git add src/App.jsx src/main.jsx src/mindtrack-assessment-perquestion-close-v17.css scripts/installAssessmentPerQuestionCloseV17.mjs tests/assessmentPerQuestionCloseV17.test.mjs README_ASSESSMENT_PERQUESTION_CLOSE_V17_TAGALOG.md
git diff --cached --check
git --no-pager diff --cached --stat
git commit -m "Fix assessment per-question contrast and modal close v17"
git push origin fix/mindtrack-staging-issues
```

## Browser verification on Railway staging
- Login as counselor > Assessment Cases > View Assessments.
- Scroll to Psychological Assessment Answers and confirm all answer values are dark and readable on light chips in dark mode.
- Click X on top right and confirm modal disappears and `?case=` is removed.
- Reopen another record; verify it still opens normally, and browser refresh preserves an intentionally open case.
- Test light mode and mobile.
- Verify no previously confidential answers are shown on the Super Admin side.

**Status:** static tests only until verified on your latest local branch and Railway deployment.
