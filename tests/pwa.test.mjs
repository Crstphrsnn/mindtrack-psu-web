import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = path => readFileSync(path, "utf8");

test("PWA manifest and required icons are included", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(manifest.short_name, "MindTrack");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  assert.ok(manifest.icons.some(icon => icon.sizes === "192x192"));
  assert.ok(manifest.icons.some(icon => icon.sizes === "512x512"));
  assert.ok(manifest.icons.some(icon => icon.purpose === "maskable"));
  assert.ok(existsSync("public/icons/mindtrack-192.png"));
  assert.ok(existsSync("public/icons/mindtrack-512.png"));
  assert.ok(existsSync("public/icons/mindtrack-maskable-512.png"));
});

test("PWA service worker caches same-origin shell but not MySQL API responses", () => {
  const sw = read("public/sw.js");
  assert.match(sw, /cacheBuiltAppShell/);
  assert.match(sw, /request\.mode === "navigate"/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /url\.pathname\.startsWith\("\/api\/"\)/);
});

test("MindTrack registers the service worker and exposes install UX", () => {
  const main = read("src/main.jsx");
  const pwa = read("src/pwa.js");
  const app = read("src/App.jsx");
  const index = read("index.html");

  assert.match(main, /import "\.\/pwa"/);
  assert.match(pwa, /navigator\.serviceWorker\.register\("\/sw\.js"/);
  assert.match(app, /<PWAStatus \/>/);
  assert.match(index, /rel="manifest" href="\/manifest\.webmanifest"/);
});
