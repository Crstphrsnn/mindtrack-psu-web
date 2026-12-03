import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readScreenId, screenRouteWithParams } from '../src/utils/screenDeepLink.mjs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const inventory = readFileSync(new URL('../src/pages/counselor/IndividualInventory.jsx', import.meta.url), 'utf8');
const theme = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');
const serviceWorker = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('deep links keep the existing pathname and unrelated query keys', () => {
  const location={pathname:'/cases',search:'?page=3&filter=college',hash:''};
  assert.deepEqual(screenRouteWithParams(location,{case:'a_123'}),{
    pathname:'/cases',search:'?page=3&filter=college&case=a_123',hash:''
  });
  assert.equal(readScreenId('?case=a_123','case'),'a_123');
  assert.equal(screenRouteWithParams(location,{case:null}).search,'?page=3&filter=college');
});

test('query helper rejects unsafe IDs and never accepts external redirect paths', () => {
  assert.equal(readScreenId('?case=..%2Fsecret','case'),'');
  assert.equal(readScreenId('?case=%00abc','case'),'');
  assert.equal(readScreenId('?case=%5Croot','case'),'');
  assert.equal(readScreenId('?case='+'a'.repeat(241),'case'),'');
});

test('assessment case is restored using authorized rows and close clears URL', () => {
  assert.match(app,/caseIdFromUrl = readScreenId\(location.search, "case"\)/);
  assert.match(app,/rows\.find\(row => String\(row.id\) === caseIdFromUrl\)/);
  assert.match(app,/screenRouteWithParams\(location, \{ case: null \}\)/);
  assert.match(app,/screenRouteWithParams\(location, \{ case: row.id \}\)/);
});

test('counseling requests preserve selected record without storing notes', () => {
  assert.match(app,/requestIdFromUrl = readScreenId\(location.search, 'request'\)/);
  assert.match(app,/enrichedRows\.find\(row => String\(row.id\) === requestIdFromUrl\)/);
  assert.match(app,/screenRouteWithParams\(location, \{ request: null \}\)/);
  assert.doesNotMatch(app,/screenRouteWithParams\([^\n]+\{\s*(?:privateNotes|counselorRemarks|answers):/);
});

test('user profiles only reopen a role-authorized returned account', () => {
  assert.match(app,/profileIdFromUrl = readScreenId\(location.search, 'profile'\)/);
  assert.match(app,/users\.find\(account => String\(account.id\) === String\(id\) && accountApprovalStatus\(account\) !== "Rejected"\)/);
  assert.match(app,/screenRouteWithParams\(location, \{ profile: null \}\)/);
});

test('walk-in details/edit form and report tabs survive page refresh', () => {
  assert.match(inventory,/readScreenId\(location.search, 'entry'\)/);
  assert.match(inventory,/readScreenId\(location.search, 'edit'\)/);
  assert.match(inventory,/updateView\(\{tab:'new',entry:null,edit:null\}\)/);
  assert.match(app,/reportTabFromUrl = new URLSearchParams\(location.search\)\.get\('tab'\)/);
  assert.match(app,/'inventory'\]\)/);
});

test('dark backgrounds pair with light text for multiple roles and modal surfaces', () => {
  assert.match(theme,/:root\[data-theme="dark"\] \.app-shell \.content :is\(/);
  assert.match(theme,/\.mindtrack-history-screen-header/);
  assert.match(theme,/\.review-request-modal-card/);
  assert.match(theme,/\.mindtrack-calendar-day:not\(\.selected\)/);
  assert.match(theme,/background-color: var\(--theme-surface\) !important;/);
  assert.match(theme,/color: #f4f9ff !important;/);
  assert.match(theme,/@media print/);
});

test('dark mode is applied before React paints and PWA cache is refreshed', () => {
  assert.match(shell,/localStorage\.getItem\('mindtrack-theme'\)/);
  assert.match(shell,/document\.documentElement\.dataset\.theme = theme/);
  assert.match(serviceWorker,/mindtrack-mysql-pwa-shell-v11-v25-rejection-notice/);
  assert.match(serviceWorker,/url\.pathname\.startsWith\("\/api\/"\)/);
});
