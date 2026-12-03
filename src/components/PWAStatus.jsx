import React, { useEffect, useState } from "react";
import { Download, WifiOff, X } from "lucide-react";

function isStandalone() {
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true
  );
}

function isIosBrowser() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent || "");
}

export default function PWAStatus() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => isStandalone());
  const [online, setOnline] = useState(() => navigator.onLine);
  const [offlineReady, setOfflineReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [iosHintDismissed, setIosHintDismissed] = useState(false);

  useEffect(() => {
    const onBeforeInstall = event => {
      event.preventDefault();
      setInstallPrompt(event);
      setDismissed(false);
    };

    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onOfflineReady = () => {
      setOfflineReady(true);
      window.setTimeout(() => setOfflineReady(false), 4500);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("mindtrack:pwa-offline-ready", onOfflineReady);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("mindtrack:pwa-offline-ready", onOfflineReady);
    };
  }, []);

  async function installApp() {
    if (!installPrompt) return;

    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  const showInstall = Boolean(installPrompt) && !installed && !dismissed;
  const showIosHint =
    isIosBrowser() && !installed && !installPrompt && !iosHintDismissed && !dismissed;
  const showOfflineReady = offlineReady && !dismissed && online;

  if (!online) {
    return (
      <div className="pwa-status pwa-status-offline" role="status" aria-live="polite">
        <WifiOff size={18} aria-hidden="true" />
        <div>
          <strong>You&apos;re offline</strong>
          <span>The MindTrack interface can open offline, but MySQL data actions need an internet connection.</span>
        </div>
      </div>
    );
  }

  if (showInstall) {
    return (
      <div className="pwa-status" role="status" aria-live="polite">
        <Download size={18} aria-hidden="true" />
        <div>
          <strong>Install MindTrack</strong>
          <span>Add MindTrack to this device for a standalone app experience.</span>
        </div>
        <button type="button" className="pwa-status-action" onClick={installApp}>
          Install
        </button>
        <button
          type="button"
          className="pwa-status-close"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss install notice"
        >
          <X size={17} />
        </button>
      </div>
    );
  }

  if (showIosHint) {
    return (
      <div className="pwa-status" role="status" aria-live="polite">
        <Download size={18} aria-hidden="true" />
        <div>
          <strong>Install MindTrack</strong>
          <span>On iPhone or iPad, use Share, then choose Add to Home Screen.</span>
        </div>
        <button
          type="button"
          className="pwa-status-close"
          onClick={() => setIosHintDismissed(true)}
          aria-label="Dismiss install instructions"
        >
          <X size={17} />
        </button>
      </div>
    );
  }

  if (showOfflineReady) {
    return (
      <div className="pwa-status pwa-status-success" role="status" aria-live="polite">
        <Download size={18} aria-hidden="true" />
        <div>
          <strong>Ready for offline launch</strong>
          <span>MindTrack&apos;s application shell has been cached on this device.</span>
        </div>
      </div>
    );
  }

  return null;
}
