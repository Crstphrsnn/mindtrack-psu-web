import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { safeReturnRoute, makeReturnToLoginPath } from '../src/utils/returnToRoute.mjs';
import { COLLEGE_OPTIONS, collegePrograms } from '../src/config/collegeRoster.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = path => readFileSync(join(root, path), 'utf8');
const inventory = src('src/pages/counselor/IndividualInventory.jsx');

test('Inventory New Entry uses official college dropdown and college-dependent program dropdown', () => {
  assert.match(inventory, /\['college','College','college'\]/);
  assert.match(inventory, /\['program','Course & Program','program'\]/);
  assert.match(inventory, /COLLEGE_OPTIONS\.map\(/);
  assert.match(inventory, /collegePrograms\(canonicalCollegeName\(form\.college\)\)/);
  assert.match(inventory, /const setCollege = value => setForm\(old => \(\{ \.\.\.old,college:value,program:'' \}\)\)/);
  assert.match(inventory, /disabled=\{!form\.college \|\| !COLLEGE_OPTIONS\.includes\(form\.college\)\}/);
  assert.equal(COLLEGE_OPTIONS.length, 6);
  for (const college of COLLEGE_OPTIONS) {
    assert.ok(collegePrograms(college).length > 0, `Missing programs for ${college}`);
  }
});

test('Sex picker offers Female, Male, Prefer not to say, but not Intersex', () => {
  assert.match(inventory, /key==='sex'\?\['Female','Male','Prefer not to say'\]/);
  assert.doesNotMatch(inventory, /'Female','Male','Intersex'/);
  // Existing legacy values are not silently erased on editing or viewing.
  assert.match(inventory, /Previously saved value \(choose a current option\)/);
});

test('linked student college is normalized and program is carried into inventory', () => {
  assert.match(inventory, /college: canonicalCollegeName\(row\?\.department \|\| row\?\.college \|\| previous\.college\)/);
  assert.match(inventory, /program: row\?\.program \|\| previous\.program/);
});

test('safeReturnRoute preserves allowed views with query and hash after login', () => {
  assert.equal(safeReturnRoute('/cases?student=abc#details'), '/cases?student=abc#details');
  assert.equal(safeReturnRoute('/individual-inventory'), '/individual-inventory');
  assert.equal(safeReturnRoute('/reports'), '/reports');
  assert.equal(makeReturnToLoginPath({ pathname:'/cases', search:'?student=abc', hash:'' }), '/login?next=%2Fcases%3Fstudent%3Dabc');
});

test('return path rejects external URLs, protocol-relative URLs and unrecognized routes', () => {
  for (const value of ['https://evil.example', '//evil.example', '/%2f%2fevil', '/login', '/auth/confirm', '/nonexistent', '/\\evil']) {
    assert.equal(safeReturnRoute(value), '/dashboard');
  }
});

test('auth routes restore only allowed path and still enforce counselor and super admin guards', () => {
  const guard = src('src/components/RouteGuards.jsx');
  const login = src('src/pages/auth/Login.jsx');
  assert.match(guard, /makeReturnToLoginPath\(location\)/);
  assert.match(guard, /allowedRoles\.includes\(user\.role\)/);
  assert.match(login, /navigate\(nextPage, \{ replace: true \}\)/);
  assert.match(login, /safeReturnRoute\(/);
});

test('dark-mode rules target input text, card labels, stats, navigation and active tabs', () => {
  const theme = src('src/theme.css');
  assert.match(theme, /FOLLOW-UP: shared dark-mode legibility across ALL MindTrack role workspaces/);
  assert.match(theme, /inventory-card, \.inventory-detail-grid > div/);
  assert.match(theme, /input, select, textarea\):disabled/);
  assert.match(theme, /\.sidebar :is\(\.nav-link, \.nav-link span\)/);
  assert.match(theme, /\.inventory-tabs button\.active/);
});
