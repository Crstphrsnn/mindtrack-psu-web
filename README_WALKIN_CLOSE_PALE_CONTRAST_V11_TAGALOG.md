# MindTrack Walk-in Close + Pale Card Contrast v11 (TAGALOG)

**Patch only.** Hindi buong MindTrack. Hindi nito papalitan ang `src/App.jsx`, `src/theme.css`, schema, counselor notes, records, at permissions. Pinapalaki ang Walk-in Counseling **View Details → Close** button; sticky ito kahit may mahabang case details, kasama ang phone. Sa mapuputing counselor panels sa dark mode, dark navy ang regular text at dark-blue gradient ang section headings.

## Install sa VS Code PowerShell

```powershell
cd "C:\Users\Admin\Downloads\MindTrack\mindtrack-firebase-refined"
git branch --show-current
git status -sb
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_WalkIn_Close_Pale_Contrast_PATCH_v11.zip" -DestinationPath . -Force
node .\scripts\installWalkinPaleContrastV11.mjs --check
```

Kapag **Compatible**, run:

```powershell
node .\scripts\installWalkinPaleContrastV11.mjs --install
node .\scripts\installWalkinPaleContrastV11.mjs --check
node --test .\tests\walkinPaleContrastV11.test.mjs
npm test
npm run build
git diff --check
```

Kapag `INCOMPATIBLE`, huwag i-force at huwag palitan ang App.jsx. I-send ang error. Installer adds one CSS import to `src/main.jsx` and backs up original as `src/main.jsx.before-walkin-v11.bak`. The extracted CSS is `src/mindtrack-walkin-pale-contrast-v11.css`.

## Git commit (kung tests passed at nakita mo ang intended files)

```powershell
git add src/main.jsx src/mindtrack-walkin-pale-contrast-v11.css
git add scripts/installWalkinPaleContrastV11.mjs tests/walkinPaleContrastV11.test.mjs
git add README_WALKIN_CLOSE_PALE_CONTRAST_V11_TAGALOG.md
git --no-pager diff --cached --name-only
git diff --cached --check
git commit -m "Make walk-in modal close accessible and fix pale counselor text"
git push origin fix/mindtrack-staging-issues
```

**Huwag `git add .`.** Huwag i-commit `.env`, `.bak` or old patch archives.

## Railway staging verification

1. Open Counselor → Walk-in Counseling → View Details. Click **Close** near the top, after scrolling down and up, and on mobile. It should close; don't assume JavaScript fixes from CSS if a different close-handler bug still exists.
2. Check dark mode on Counselor Transfers (white new request and history cards), dashboard badges, assessment tables, and Counseling Requests. Light surface -> dark text; dark surface -> light text. Gradient headings are limited to larger text.
3. Verify mobile layout and refresh behavior separately. No change to PWA hosting, backend data, or permissions in this patch.

**Validation:** Static CSS + JS tests on uploaded source. Full Vite build and Railway clicks still require local/live verification.
