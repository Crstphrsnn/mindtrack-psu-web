# MindTrack PATCH v15 — Assessment History input contrast fix

## Ano ang inayos?
- Inayos ang **dark mode contrast** sa **Psychological Assessment Case** modal.
- Yung mga naka-input na values sa **Assessment History** score chips (WHO-5, PHQ-9, GAD-7, DASS-D, DASS-A, DASS-S) ay readable na sa dark mode.
- Inayos din ang supporting text gaya ng history date, short status text, at detail labels sa parehong modal.
- **Light mode** styling remains unchanged.

## Files included
- `src/mindtrack-assessment-input-contrast-v15.css`
- `scripts/installAssessmentInputContrastV15.mjs`
- `tests/assessmentInputContrastV15.test.mjs`

## Install
```powershell
node .\scripts\installAssessmentInputContrastV15.mjs --check
node .\scripts\installAssessmentInputContrastV15.mjs --install
node --test .\tests\assessmentInputContrastV15.test.mjs
```
