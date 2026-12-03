#!/usr/bin/env node
// MindTrack V9: safe, additive CSS import installer. Does not edit App.jsx.
import { existsSync, readFileSync, writeFileSync, copyFileSync, renameSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mainPath = join(root, 'src', 'main.jsx');
const cssPath = join(root, 'src', 'mindtrack-dark-contrast-v9.css');
const importLine = 'import "./mindtrack-dark-contrast-v9.css";';
const mode = process.argv[2] || '--check';
if (!['--check', '--install'].includes(mode)) {
  console.error('Usage: node scripts/installDarkContrastV9.mjs --check|--install');
  process.exit(2);
}
if (!existsSync(mainPath) || !existsSync(cssPath)) {
  console.error('MISSING FILE: extract the patch ZIP directly into the MindTrack project root.');
  process.exit(1);
}
if (!statSync(cssPath).isFile()) {
  console.error('INVALID PATCH: stylesheet is not a regular file.');
  process.exit(1);
}
const original = readFileSync(mainPath, 'utf8');
if (original.includes('mindtrack-dark-contrast-v9.css')) {
  console.log('ALREADY INSTALLED: CSS import is present. No changes needed.');
  process.exit(0);
}
if (!original.includes('ReactDOM.createRoot') || !original.includes('ThemeToggle')) {
  console.error('INCOMPATIBLE: unexpected src/main.jsx structure. Nothing modified.');
  process.exit(1);
}
const cssImports = [...original.matchAll(/^import\s+["'][^"']+\.css["']\s*;?[ \t]*$/gm)];
if (!cssImports.length || !original.includes('theme.css')) {
  console.error('INCOMPATIBLE: expected theme CSS import was not found. Nothing modified.');
  process.exit(1);
}
const last = cssImports.at(-1);
const end = last.index + last[0].length;
const revised = original.slice(0, end) + '\n' + importLine + original.slice(end);
console.log('Compatible. Will add 1 CSS import to src/main.jsx; will not replace App.jsx or theme.css.');
if (mode === '--check') process.exit(0);
const backup = mainPath + '.before-dark-contrast-v9.bak';
if (existsSync(backup)) {
  console.error('BACKUP EXISTS: src/main.jsx.before-dark-contrast-v9.bak; rename or archive it before retrying. Nothing modified.');
  process.exit(1);
}
copyFileSync(mainPath, backup);
const temporary = mainPath + '.v9-temp';
try {
  writeFileSync(temporary, revised, 'utf8');
  renameSync(temporary, mainPath);
  console.log('INSTALLED: src/main.jsx imports the additive v9 CSS. Backup:', backup);
} catch (error) {
  console.error('Install failed:', error.message);
  process.exit(1);
}
