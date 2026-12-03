import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const css = fs.readFileSync(path.join(root, "src/mindtrack-profile-contrast-v12.css"), "utf8");
const main = fs.readFileSync(path.join(root, "src/main.jsx"), "utf8");

const colorPair = (blockFragment, background, ink) => {
  assert.match(css, new RegExp(blockFragment));
  assert.ok(css.includes(background), `missing ${background}`);
  assert.ok(css.includes(ink), `missing ${ink}`);
};

test("V12 stylesheet loads after existing themes (once installed)", () => {
  assert.ok(main.includes('import "./mindtrack-profile-contrast-v12.css";'));
  assert.ok(main.lastIndexOf('import "./mindtrack-profile-contrast-v12.css";') > main.indexOf('import "./theme.css";'));
});
test("only dark mode gets overridden, not light mode", () => {
  assert.match(css, /html\[data-theme="dark"\]/);
  assert.doesNotMatch(css, /:root\s*\{\s*--/);
});
test("assessment scores get navy text on pale background", () => colorPair("profile-assessment-score-list", "#e9f3ff", "#123352"));
test("transfer documentation has high contrast", () => colorPair("transfer-documentation-notice", "#e7f1ff", "#15365b"));
test("pale counselor / transfer identity badges have navy labels", () => colorPair("assigned-counselor-department-badge", "#e8f2ff", "#15365b"));
test("assessment remarks have readable ink", () => colorPair("profile-assessment-remark", "#e7f2ff", "#15395e"));
test("supports dark-only historic cards and contains no permission changes", () => {
  assert.match(css, /\.profile-history-card/);
  assert.doesNotMatch(css, /api\/|localStorage|sessionStorage|fetch\(/);
});
