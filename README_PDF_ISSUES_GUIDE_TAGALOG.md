# MindTrack — Fixes mula sa TEACHING-AND-NON_SUPER-ADMIN-SIDE.pdf

Base: `mindtrack-psu-web-fix-mindtrack-staging-issues (2).zip`
Araw: November 27, 2026

## Ano ang binago

1. **PDF pp. 1–3: Teaching/Non-teaching notifications at History** — ang **View update** para sa referral ay nagbubukas na ng `/referrals?tab=updates` (My Referral Updates). Ang **View referral updates** mula sa History ay doon din dumidiretso. Sinusuportahan ng Referrals page ang URL tab parameter sa reload/deep link.
2. **PDF p. 2: Referral slip** — sa ilalim ng **PSU Referral Slip Details**, nagpapakita na ng read-only na **Current referral status**, **Counselor remarks/instructions**, at **Last updated** para sa referral na ginawa ng staff. Hindi ipinapakita ang private counseling notes.
3. **PDF pp. 4, 6: Psychological Assessment** — inayos ang URL/state synchronization ng assessment case history upang hindi magkarera ang navigation at ang napiling older assessment. Nilagyan ng stopPropagation ang assessment modal close buttons. In-import ang dating existing ngunit nakalimutang `mindtrack-assessment-perquestion-close-v17.css` para sa dark-mode visibility ng test answers. Ang dashboard **View Assessments** ay gumagamit pa rin ng existing `/cases` -> Psychological Assessment read-only review modal.
4. **PDF p. 5: Rejected accounts** — pagkatapos ng successful reject, agad na itinatago ang account sa default Accounts at User Profiles lists habang pinananatili ang audit history sa database. Available pa rin sa **Show rejected registrations (audit history)**. Pinahusay ang filter layout at overflowing table.
5. **PDF p. 6: Counseling Request** — malinaw na read-only/disabled para sa Super Admin ang Counselor remarks. Counselor-only edit at private notes protections ay pinanatili.
6. **PDF pp. 6–7: Walk-in Counseling at Dark Mode** — inayos ang Walk-in Counseling card layout, responsive columns, details spacing at contrast sa dark theme. Existing **View Details** button pa rin ang gateway sa full information.

## Mga file na binago/idinagdag

- `src/App.jsx` — business UI and routing.
- `src/main.jsx` — theme override and existing v17 stylesheet import.
- `src/mindtrack-pdf-request-fixes.css` — NEW styles.
- `tests/pdfRequestedFlowsNov2026.test.mjs` — NEW regression assertions.
- `README_PDF_ISSUES_GUIDE_TAGALOG.md` — instructions.

**Hindi binago:** server/API permissions, MySQL schema, passwords, env variables, user or referral database records. Never upload your `.env` to GitHub.

## Paano i-update sa VSCodium terminal (PowerShell sa Windows)

**1. Mag-clone ng tunay mong GitHub repository.** Hindi sapat ang GitHub Download ZIP para sa `git push`: wala itong `.git` history. Pumunta sa repository sa GitHub > green **Code** > **HTTPS**, at kopyahin ang totoong URL.

```powershell
cd "$env:USERPROFILE\Downloads"
git clone "ILAGAY-ANG-HTTPS-URL-NG-GITHUB-REPOSITORY" MindTrack-GitHub
cd .\MindTrack-GitHub
git remote -v
git branch --show-current
```

Kung mayroon ka nang naka-clone na repository, sa folder na iyon na lang mag-`cd`; huwag mag-clone ulit.

**2. I-extract ang PATCH ZIP** na dinownload. Sa VSCodium terminal, habang nasa `MindTrack-GitHub` folder:

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MindTrack_PDF_Fixes_PATCH.zip" -DestinationPath "$env:USERPROFILE\Downloads\MindTrackPDFPatch" -Force
```

**3. Kopyahin LANG ang files na kailangang i-update.**

```powershell
$patch = "$env:USERPROFILE\Downloads\MindTrackPDFPatch"
Copy-Item "$patch\src\App.jsx" ".\src\App.jsx" -Force
Copy-Item "$patch\src\main.jsx" ".\src\main.jsx" -Force
Copy-Item "$patch\src\mindtrack-pdf-request-fixes.css" ".\src\mindtrack-pdf-request-fixes.css" -Force
Copy-Item "$patch\tests\pdfRequestedFlowsNov2026.test.mjs" ".\tests\pdfRequestedFlowsNov2026.test.mjs" -Force
Copy-Item "$patch\README_PDF_ISSUES_GUIDE_TAGALOG.md" ".\README_PDF_ISSUES_GUIDE_TAGALOG.md" -Force
```

**Important:** Ang patch ay gawa para sa code na nasa ibinigay mong ZIP. Kung may mga mas bagong commit ka sa GitHub pagkatapos ng ZIP na iyon, **i-review muna ang `git diff`** at huwag basta i-overwrite ang `App.jsx` sa mas bagong source. Gumawa muna ng backup o sariling branch.

**4. I-check, install, test, build.** Kailangan ng internet access para sa npm packages.

```powershell
git status
npm ci
node --test tests/pdfRequestedFlowsNov2026.test.mjs
npm run build
```

Optional local frontend:

```powershell
npm run dev
```

Buksan sa browser ang local URL na ipinapakita ng Vite (karaniwang `http://localhost:5173`). Para sa authenticated pages, kailangan ring maayos ang iyong API/MySQL and local `.env` setup.

**5. Kapag na-review at pasado sa local testing, i-push.**

```powershell
git add src/App.jsx src/main.jsx src/mindtrack-pdf-request-fixes.css tests/pdfRequestedFlowsNov2026.test.mjs README_PDF_ISSUES_GUIDE_TAGALOG.md
git commit -m "Fix staff referral updates and Super Admin UI issues"
$branch = git branch --show-current
git push -u origin $branch
```

**6. Railway:** GitHub push ay magde-deploy lang kapag connected ang Railway service sa tamang GitHub repo at branch. Tingnan ang Deployments at logs; huwag i-delete o i-reset ang live MySQL database.

## Mga kailangang manual acceptance test

- **Teaching/Non-teaching**: Mag-sign in -> Notifications -> **View update** sa referral: dapat **My Referral Updates**. History -> **View referral updates**: same tab. Sa **View referral slip**, makikita ang current status at actual counselor remarks mula sa updated referral.
- **Super Admin**: Dashboard -> View Assessments sa student na may 2+ assessments; palitan ang date ng Assessment History; dapat magbago ang score/severity ayon sa piniling record. Close and reopen. Accounts/User Profiles -> Reject pending test account; mawala sa default list, makita pa rin kapag nilagyan ng check ang audit toggle.
- **Counseling Requests**: Buksan ang request bilang Super Admin; dapat hindi nai-edit ang Counselor remarks. Walang counselor-only private notes.
- **Walk-in Counseling**: Mga card ay compact; View Details lang magbubukas ng full record. Test sa desktop at phone widths.
- **Dark mode**: I-test ang cards, table, modal, input, read-only remarks, at per-question assessment answers sa lahat ng roles.

## Validation at limitasyon

- New focused test: `node --test tests/pdfRequestedFlowsNov2026.test.mjs` -> 6 passed.
- New full static/regression run: 267 total, 265 passed, 2 failed. Ang 2 failures na ito ay nasa legacy installer/variable-name assertions na **failing na rin sa original ZIP** (ang original run ay 261 total, 257 passed, 4 failed). Hindi sila bagong regression; pero hindi ibig sabihin nito na fully verified ang buong app.
- JSX syntactic parsing: successful, 0 syntax errors sa mga updated JSX file.
- **Hindi nakapag-run ng production Vite build rito** dahil hindi available ang npm registry sa execution environment (`EAI_AGAIN`). Run `npm ci`, `npm run build`, at browser role-based tests sa sarili mong computer bago i-push/deploy.
- Hindi ko na-access ang live Railway/MySQL credentials kaya hindi pa confirmed ang live data flow at browser rendering. Walang automatic push sa iyong GitHub na nangyari.
