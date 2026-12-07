if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/"
      });

      await navigator.serviceWorker.ready;
      window.dispatchEvent(new CustomEvent("mindtrack:pwa-offline-ready"));

      // Ask the browser to re-check the worker on each fresh app load. Static
      // assets themselves use network-first caching, so normal deployments can
      // update without caching sensitive Firebase API responses.
      registration.update().catch(() => {});
    } catch (error) {
      console.error("MindTrack service worker registration failed:", error);
    }
  });
}
