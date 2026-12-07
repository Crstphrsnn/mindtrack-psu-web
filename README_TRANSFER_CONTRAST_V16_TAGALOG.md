# MindTrack PATCH v16 — Counselor Transfers Dark Mode Text Contrast

## Sakop
- Counselor > Transfers **lang** (hindi buong MindTrack).
- Dark navy background: light text sa titles, labels, hints, request cards at History tabs.
- Light pastel summary cards at approval note: dark text na readable.
- High-contrast form controls at actions, kasama ang disabled button labels.
- Walang changes sa transfer approval process, MySQL, role permissions, user records, o light-mode interface.

## Installation (VS Code PowerShell)
1. I-download ang ZIP sa Downloads.
2. Magpunta sa project root:
   cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
3. I-extract:
   Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_Transfers_DarkMode_Contrast_PATCH_v16.zip" -DestinationPath . -Force
4. Check, then install:
   node .\scripts\installTransferContrastV16.mjs --check
   node .\scripts\installTransferContrastV16.mjs --install
5. Tests:
   node --test .\tests\transferContrastV16.test.mjs
   npm test
   npm run build
   git diff --check

**Kung INCOMPATIBLE**, huwag mag-force overwrite; ipa-review ang current CounselorTransfers.jsx.

## Staging validation
Open Counselor -> Transfers in both themes; verify New Request heading, Assigned student and Receiving counselor labels, Reason for transfer, Hide/Show, Incoming / Outgoing / History, resolved transfer cards, and pastel counters.

## Git stage only this patch
   git add src/pages/counselor/CounselorTransfers.jsx src/pages/counselor/CounselorTransfers.contrast-v16.css scripts/installTransferContrastV16.mjs tests/transferContrastV16.test.mjs README_TRANSFER_CONTRAST_V16_TAGALOG.md
   git diff --cached --check
   git commit -m "Fix counselor transfers dark-mode contrast v16"
   git push origin fix/mindtrack-staging-issues

Note: GitHub/Railway deployment is not automatic until this patch is installed, tested, committed and pushed. If earlier PWA cache v7/v10 test still fails, resolve it before deployment.
