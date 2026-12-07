const SHELL_CACHE = "mindtrack-mysql-pwa-shell-v11-v25-rejection-notice-v27-list-edit-v31-ui-v33-schedule-v34-history-ui-v35-transfer-notices-v36-decline-assessment-v37-stability-v38-transfer-requests-ui-v39-admin-lists-v40-counselor-list-v43-admin-overview-v44-ui-regression-v45-calm-tables-v47-admin-assessment-refinement-v49-walkin-status-notices-v50-targeted-alignment-v51-client-ui-v52-branding-v53-ivory-reports-v54-walkin-remarks-v55-counseling-fixes-v56-approval-email-v57-walkin-sessions-v58-session-popup";
const RUNTIME_CACHE = "mindtrack-mysql-pwa-runtime-v11-v25-rejection-notice-v27-list-edit-v31-ui-v33-schedule-v34-history-ui-v35-transfer-notices-v36-decline-assessment-v37-stability-v38-transfer-requests-ui-v39-admin-lists-v40-counselor-list-v43-admin-overview-v44-ui-regression-v45-calm-tables-v47-admin-assessment-refinement-v49-walkin-status-notices-v50-targeted-alignment-v51-client-ui-v52-branding-v53-ivory-reports-v54-walkin-remarks-v55-counseling-fixes-v56-approval-email-v57-walkin-sessions-v58-session-popup";
const CORE_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/mindtrack-192.png",
  "/icons/mindtrack-512.png",
  "/icons/mindtrack-maskable-512.png",
  "/icons/apple-touch-icon.png"
];

async function cacheBuiltAppShell(cache) {
  const response = await fetch("/index.html", { cache: "reload" });
  if (!response.ok) return;

  const html = await response.clone().text();
  await cache.put("/index.html", response.clone());
  await cache.put("/", response.clone());

  const assetUrls = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
    .map(match => match[1])
    .filter(url => url.startsWith("/") && !url.startsWith("//"));

  await Promise.allSettled(
    [...new Set(assetUrls)].map(async url => {
      const asset = await fetch(url, { cache: "reload" });
      if (asset.ok) await cache.put(url, asset);
    })
  );
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.allSettled(CORE_URLS.map(url => cache.add(url)));
    await cacheBuiltAppShell(cache);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const allowed = new Set([SHELL_CACHE, RUNTIME_CACHE]);
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => !allowed.has(key)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await cache.put(request, fresh.clone());
    return fresh;
  } catch (error) {
    return (await cache.match(request)) ||
      (fallbackUrl ? await caches.match(fallbackUrl) : undefined) ||
      Response.error();
  }
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never cache MySQL API / authentication responses or personal counseling data.
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL_CACHE, "/index.html"));
    return;
  }

  const cacheableDestinations = new Set([
    "script",
    "style",
    "image",
    "font",
    "manifest"
  ]);

  if (cacheableDestinations.has(request.destination)) {
    event.respondWith(networkFirst(request, RUNTIME_CACHE));
  }
});
