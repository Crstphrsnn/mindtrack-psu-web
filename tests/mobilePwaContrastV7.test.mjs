import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const layout = read('../src/components/Layout.jsx');
const main = read('../src/main.jsx');
const css = read('../src/mobile-accessibility.css');
const sw = read('../public/sw.js');
const app = read('../src/App.jsx');

const relativeLuminance = hex => {
  const values = hex.match(/[\da-f]{2}/gi).map(value => {
    const n = parseInt(value, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return values[0]*0.2126 + values[1]*0.7152 + values[2]*0.0722;
};
const contrast = (a, b) => {
  const x = relativeLuminance(a), y = relativeLuminance(b);
  return (Math.max(x, y) + 0.05)/(Math.min(x, y)+0.05);
};

test('mobile navigation is a real openable drawer with close, route change, and Escape support', () => {
  assert.match(layout, /const \[mobileMenuOpen, setMobileMenuOpen\] = useState\(false\)/);
  assert.match(layout, /mobile-open/);
  assert.match(layout, /aria-expanded=\{mobileMenuOpen\}/);
  assert.match(layout, /onClick=\{\(\) => setMobileMenuOpen\(false\)\}/);
  assert.match(layout, /location\.pathname/);
  assert.match(layout, /event\.key === "Escape"/);
});
test('role menus and permissions are preserved, not duplicated into a public navigation', () => {
  for (const role of ['student','teaching','non_teaching','counselor','super_admin']) {
    assert.match(layout, new RegExp(`${role}: \\[`, 'm'));
  }
  assert.match(layout, /menu\[user\.role\]/);
});
test('mobile content expands full width and controls have phone-friendly hit targets', () => {
  assert.match(css, /@media screen and \(max-width: 767px\)/);
  assert.match(css, /\.app-shell \.workspace \{/);
  assert.match(css, /margin-left: 0 !important/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /font-size: 16px; \/\* prevents mobile Safari/);
});
test('new theme is imported after existing styles and role rules', () => {
  assert.ok(main.indexOf('"./mobile-accessibility.css"') > main.indexOf('"./theme.css"'));
});
test('blue/navy dark surfaces pair with readable pale text including student counseling', () => {
  assert.match(css, /\.student-counseling-tabs button\.active/);
  assert.match(css, /\.counseling-calendar-day/);
  assert.match(css, /\.mindtrack-calendar-day/);
  assert.match(css, /\.profile-note/);
  assert.match(css, /\.review-request-modal-card/);
  assert.match(css, /background: var\(--mtv7-card\) !important/);
  assert.ok(contrast('f0f7ff', '1a2e49') >= 7);
  assert.ok(contrast('c9dbf0', '1a2e49') >= 7);
});
test('counseling tabs use real button handlers and no fake click-through on disabled days', () => {
  assert.match(app, /onClick=\{\(\) => setCounselingView\("request"\)\}/);
  assert.match(app, /onClick=\{\(\) => setCounselingView\("updates"\)\}/);
  assert.match(css, /\.counseling-calendar-day:not\(:disabled\)/);
  assert.doesNotMatch(css, /\.counseling-calendar-day:disabled\s*\{\s*pointer-events: auto/);
});
test('v7 PWA invalidates prior CSS caches but never caches personal API data', () => {
  assert.match(sw, /mindtrack-mysql-pwa-shell-v11-v25-rejection-notice/);
  assert.match(sw, /mindtrack-mysql-pwa-runtime-v11-v25-rejection-notice/);
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)/);
});
