# MindTrack Assessment Dark Contrast PATCH v14

## Ano ang inaayos nito
- **Psychological Assessment Case modal** sa dark mode
- **Assessment History** list readability
- **Selected Assessment Details** card readability
- **score chips / priority pills / item-level answer chips** na hindi mabasa kapag naka-dark mode

## Hindi nito binabago
- light mode layout
- database / API
- permissions / access rules
- assessment scoring logic

## Install
```powershell
node .\scripts\installAssessmentContrastV14.mjs --check
node .\scripts\installAssessmentContrastV14.mjs --install
```

## Test
```powershell
node --test .\tests\assessmentContrastV14.test.mjs
```
