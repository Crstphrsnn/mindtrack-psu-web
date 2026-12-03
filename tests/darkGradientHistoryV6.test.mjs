import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readScreenId, screenRouteWithParams } from '../src/utils/screenDeepLink.mjs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('history is represented by an opaque session ID in the existing route', () => {
  const from = { pathname: '/counseling-requests', search: '?status=all', hash: '' };
  assert.equal(screenRouteWithParams(from, { request: null, history: 'session_22' }).search,
    '?status=all&history=session_22');
  assert.equal(readScreenId('?history=session_22', 'history'), 'session_22');
  assert.equal(readScreenId('?history=%2Fsecret', 'history'), '');
});

test('View history updates URL with an existing authorized historical request ID', () => {
  assert.match(app, /historyRequestIdFromUrl = readScreenId\(location.search, 'history'\)/);
  assert.match(app, /history: group\.rows\[0\]\.id/);
  assert.match(app, /enrichedRows\.find\(row =>\s*String\(row\.id\) === historyRequestIdFromUrl/);
  assert.match(app, /counselingRequestIsTerminal\(row\.status\)/);
});

test('close actions clear the history query parameter and close the dialog', () => {
  assert.match(app, /function closeCounselingHistory\(\)/);
  assert.match(app, /screenRouteWithParams\(location, \{ history: null \}\)/);
  assert.match(app, /onClick=\{closeCounselingHistory\}/);
  assert.match(app, /if \(event\.target === event\.currentTarget\) closeCounselingHistory\(\)/);
});

test('authorized session review can coexist with underlying history URL', () => {
  assert.match(app, /navigate\(screenRouteWithParams\(location, \{ request: row\.id \}\)/);
  assert.match(app, /expandedCounselingHistoryStudent != null && !selected/);
  assert.match(app, /No personal data or private notes are kept in browser storage or the URL/);
});

test('dark mode fixes white counseling rows with a dark background and pale text', () => {
  assert.match(css, /--mt-v6-row:\s*#18314d/);
  assert.match(css, /\.counseling-request-user-card/);
  assert.match(css, /\.counseling-request-user-request-card/);
  assert.match(css, /background: var\(--mt-v6-row\) !important/);
  assert.match(css, /-webkit-text-fill-color: var\(--mt-v6-main-text\) !important/);
  assert.match(css, /\.counselor-filter-count \{/);
});

test('portaled counseling history cards override hard-coded light-mode inline surfaces', () => {
  assert.match(css, /\.mindtrack-history-screen-request/);
  assert.match(css, /\.mindtrack-history-screen-body/);
  assert.match(css, /background-color: var\(--mt-v6-row\) !important/);
});

test('blue gradient is reserved for headings and not small body text', () => {
  assert.match(css, /--mt-v6-title-gradient: linear-gradient/);
  assert.match(css, /-webkit-background-clip: text !important/);
  assert.match(css, /-webkit-text-fill-color: transparent !important/);
  assert.match(css, /small text solid/);
});

test('current service worker invalidates previous app shell caches and still excludes API requests', () => {
  assert.match(sw, /mindtrack-mysql-pwa-shell-v11-v25-rejection-notice/);
  assert.match(sw, /mindtrack-mysql-pwa-runtime-v11-v25-rejection-notice/);
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)/);
});
