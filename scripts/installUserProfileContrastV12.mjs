/**
 * MindTrack User Profile dark contrast v12: additive, compatibility-aware installer.
 * No App.jsx, theme.css, database or private data modifications.
 * Usage: node scripts/installUserProfileContrastV12.mjs --check | --install
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entryPath = path.join(project, "src", "main.jsx");
const cssPath = path.join(project, "src", "mindtrack-profile-contrast-v12.css");
const importStmt = 'import "./mindtrack-profile-contrast-v12.css";';
const mode = process.argv[2];

if (!["--check", "--install"].includes(mode)) {
  console.error("Usage: node scripts/installUserProfileContrastV12.mjs --check|--install");
  process.exit(2);
}

if (!fs.existsSync(entryPath) || !fs.existsSync(cssPath)) {
  console.error("INCOMPATIBLE: src/main.jsx or v12 stylesheet missing. Extract ZIP into project root first.");
  process.exit(1);
}

const input = fs.readFileSync(entryPath, "utf8");
const exists = /(?:^|\n)\s*import\s*["']\.\/mindtrack-profile-contrast-v12\.css["']\s*;?/m.test(input);
const cssImports = Array.from(input.matchAll(/^import\s*["']\.\/[^\r\n"']+\.css["']\s*;?\s*$/gm));
const reactMount = /ReactDOM\.createRoot\s*\(/.test(input);
const modernTheme = /import\s*["']\.\/theme\.css["']/.test(input);
if (!reactMount || !modernTheme || (!exists && cssImports.length === 0)) {
  console.error("INCOMPATIBLE: unknown main.jsx structure. No file modified.");
  process.exit(1);
}

if (exists) {
  console.log("Compatible. Already installed. 0 pending changes.");
  process.exit(0);
}

const last = cssImports[cssImports.length - 1];
const insertAt = last.index + last[0].length;
const after = input.slice(0, insertAt);
const newline = input.includes("\r\n") ? "\r\n" : "\n";
const output = after + newline + importStmt + input.slice(insertAt);

if (mode === "--check") {
  console.log("Compatible. 1 existing file to update (src/main.jsx); stylesheet already extracted.");
  process.exit(0);
}

const backup = path.join(project, "src", "main.jsx.before-profile-contrast-v12.bak");
if (!fs.existsSync(backup)) fs.copyFileSync(entryPath, backup, fs.constants.COPYFILE_EXCL);
fs.writeFileSync(entryPath, output, "utf8");
console.log("INSTALLED: v12 stylesheet import added to src/main.jsx. Source backed up.");
