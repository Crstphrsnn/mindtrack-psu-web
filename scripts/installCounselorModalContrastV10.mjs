#!/usr/bin/env node
/** MindTrack v10: additive, fail-closed installer (no wholesale App.jsx replacement).
 *  --check: dry-run; --install: backup and write ONLY after checking all targets.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const marker = "// MINDTRACK_V10_SAFE_CLOSE";
const cssImport = 'import "./mindtrack-counselor-contrast-close-v10.css";';
const gradId = "mt10-counselor-blue-gradient";

function onlyOne(source, needle, where) {
  const n = source.split(needle).length - 1;
  if (n !== 1) throw new Error(`${where}: expected exactly one compatible anchor (${n} found): ${needle.slice(0, 70)}`);
}

export function modifyApp(original) {
  if (original.includes(marker)) return original;
  let s = original;
  const handledAnchor = /const\s+handledRequestNavigationRef\s*=\s*useRef\(""\)\s*;/;
  if ((s.match(handledAnchor) || []).length !== 1) throw new Error("src/App.jsx: missing or duplicated navigation ref");
  s = s.replace(handledAnchor, (m) => `${m}\n\n  ${marker}\n  const closingRequestInProgressRef = useRef(false);`);
  const closeStart = s.indexOf("  function closeRequestReview() {");
  const nextEffect = s.indexOf("\n  useEffect(", closeStart);
  if (closeStart < 0 || nextEffect < 0) throw new Error("src/App.jsx: incompatible modal close handler");
  let close = s.slice(closeStart, nextEffect);
  onlyOne(close, "    setSelected(null);", "close handler");
  close = close.replace("    setSelected(null);", `    // Prevent URL restoration from reopening this request between state updates.\n    closingRequestInProgressRef.current = true;\n    setSelected(null);`);
  s = s.slice(0, closeStart) + close + s.slice(nextEffect);

  const openAnchor = "  function selectRequest(row) {";
  onlyOne(s, openAnchor, "explicit request selection");
  s = s.replace(openAnchor, `${openAnchor}\n    closingRequestInProgressRef.current = false;`);

  const restoreAnchor = "    if (!requestIdFromUrl || rowsAreLoading(rows) || firstRowsError(rows) || selected?.id === requestIdFromUrl) return;";
  onlyOne(s, restoreAnchor, "URL restoration");
  s = s.replace(restoreAnchor, "    if (!requestIdFromUrl || closingRequestInProgressRef.current || rowsAreLoading(rows) || firstRowsError(rows) || selected?.id === requestIdFromUrl) return;");
  const stateAnchor = "      if (!requestedRequestId) {";
  onlyOne(s, stateAnchor, "schedule request restoration");
  s = s.replace(stateAnchor, "      if (!requestedRequestId || closingRequestInProgressRef.current) {");

  const urlResetAnchor = "  // Restore only a request present in this counselor/admin's authorized collection.";
  onlyOne(s, urlResetAnchor, "URL guard reset location");
  s = s.replace(urlResetAnchor, `  // Clear the closing guard only AFTER navigation removes the request parameter.\n  useEffect(() => {\n    if (!requestIdFromUrl) closingRequestInProgressRef.current = false;\n  }, [requestIdFromUrl]);\n\n${urlResetAnchor}`);

  const xButtonAnchor = "                  onClick={\n                    closeRequestReview\n                  }";
  onlyOne(s, xButtonAnchor, "X button");
  s = s.replace(xButtonAnchor, '                  onClick={(event) => { event.preventDefault(); event.stopPropagation(); closeRequestReview(); }}');
  return s;
}

export function modifyLayout(original) {
  if (original.includes(gradId)) return original;
  const anchor = '<div className="app-shell">';
  onlyOne(original, anchor, "Layout root");
  const inject = `<div className="app-shell" data-mindtrack-role={user?.role || ""}>\n      <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", pointerEvents: "none" }}>\n        <defs>\n          <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">\n            <stop offset="0%" stopColor="#c2f1ff" />\n            <stop offset="55%" stopColor="#71bfff" />\n            <stop offset="100%" stopColor="#4080ef" />\n          </linearGradient>\n        </defs>\n      </svg>`;
  return original.replace(anchor, inject);
}

export function modifyMain(original) {
  if (original.includes(cssImport)) return original;
  const markerImport = 'import "./pwa";';
  onlyOne(original, markerImport, "main.jsx PWA import");
  return original.replace(markerImport, `${cssImport}\n${markerImport}`);
}

export function modifyServiceWorker(original) {
  if (original.includes('mindtrack-mysql-pwa-shell-v10')) return original;
  const matches = original.match(/mindtrack-mysql-pwa-(?:shell|runtime)-v\d+/g) || [];
  if (matches.length !== 2) throw new Error("public/sw.js: unsupported cache naming");
  return original.replace(/mindtrack-mysql-pwa-(shell|runtime)-v\d+/g, 'mindtrack-mysql-pwa-$1-v10');
}

export function modifyCacheVersionAssertions(original) {
  // Existing regression tests asserted an exact old PWA cache ID. Keep their
  // behavior assertions while advancing the expected ID with this update.
  if (!/mindtrack-mysql-pwa-(?:shell|runtime)-v\d+/.test(original)) return original;
  return original
    .replace(/mindtrack-mysql-pwa-(shell|runtime)-v\d+/g, 'mindtrack-mysql-pwa-$1-v10')
    .replace(/test\(['"]v\d+ service worker/, "test('v10 service worker");
}

export function planChanges(root) {
  const rules = [
    ['src/App.jsx', modifyApp],
    ['src/components/Layout.jsx', modifyLayout],
    ['src/main.jsx', modifyMain],
    ['public/sw.js', modifyServiceWorker],
    ['tests/darkGradientHistoryV6.test.mjs', modifyCacheVersionAssertions],
    ['tests/refreshDeepLinkDarkMode.test.mjs', modifyCacheVersionAssertions]
  ];
  return rules.map(([relative, transform]) => {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute)) throw new Error(`${relative}: missing source file`);
    const before = fs.readFileSync(absolute, 'utf8');
    const after = transform(before);
    return { relative, absolute, before, after, changed: before !== after };
  });
}

async function main() {
  const mode = process.argv[2];
  if (!['--check', '--install'].includes(mode)) {
    console.error('Usage: node scripts/installCounselorModalContrastV10.mjs --check | --install');
    process.exitCode = 2;
    return;
  }
  const root = process.cwd();
  const css = path.join(root, 'src/mindtrack-counselor-contrast-close-v10.css');
  if (!fs.existsSync(css) || !fs.readFileSync(css, 'utf8').includes('MindTrack v10')) {
    console.error('INCOMPATIBLE: extract the v10 ZIP into the project root first');
    process.exitCode = 1;
    return;
  }
  let plan;
  try { plan = planChanges(root); }
  catch (error) {
    console.error('INCOMPATIBLE:', error.message);
    console.error('No project files modified. Do not force overwrite; provide current src/App.jsx for reconciliation.');
    process.exitCode = 1;
    return;
  }
  const pending = plan.filter(item => item.changed);
  for (const item of plan) console.log(`${item.changed ? 'update' : 'unchanged'}\t${item.relative}`);
  console.log(`Compatible. ${pending.length} existing file(s) to update.`);
  if (mode === '--check') return;
  if (!pending.length) { console.log('Already installed.'); return; }
  for (const item of pending) {
    const backup = item.absolute + '.before-counselor-v10.bak';
    if (!fs.existsSync(backup)) fs.writeFileSync(backup, item.before, { flag: 'wx' });
  }
  for (const item of pending) fs.writeFileSync(item.absolute, item.after);
  console.log('INSTALLED. Verify with --check, node tests, npm run build and git diff.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
