import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { idleTimeoutMinutes, IDLE_WARNING_MS } from '../utils/idlePolicy.mjs';

const TIMEOUT_MS = idleTimeoutMinutes(import.meta.env.VITE_MINDTRACK_IDLE_MINUTES) * 60_000;
const KEY = 'mindtrack:session-last-interaction';
function readActive(userId) {
  try { const data = JSON.parse(localStorage.getItem(KEY) || 'null');
    return data?.userId === userId && Number.isFinite(data.at) ? data.at : 0; }
  catch { return 0; }
}
function writeActive(userId, at) {
  try { localStorage.setItem(KEY, JSON.stringify({ userId, at })); } catch {}
}

export default function IdleSessionGuard({ userId, onLogout }) {
  const [remaining, setRemaining] = useState(TIMEOUT_MS);
  const [warning, setWarning] = useState(false);
  useEffect(() => {
    let last = readActive(userId);
    if (!last) { last = Date.now(); writeActive(userId, last); }
    let lastHeartbeat = 0;
    let ending = false;
    const expire = async () => {
      if (ending) return;
      ending = true;
      try { await onLogout(); } catch {}
      window.location.replace('/login?session=idle');
    };
    const tick = () => {
      last = Math.max(last, readActive(userId));
      const left = Math.max(0, TIMEOUT_MS - (Date.now() - last));
      setRemaining(left);
      setWarning(left > 0 && left <= IDLE_WARNING_MS);
      if (left === 0) void expire();
    };
    const heartbeat = () => {
      if (ending) return;
      const now = Date.now();
      if (now - last < 1000) return;
      last = now;
      writeActive(userId, now);
      tick();
      if (now - lastHeartbeat > 45_000) {
        lastHeartbeat = now;
        void api('/auth/activity', { method: 'POST' }).catch(error => {
          if (error?.status === 401) void expire();
        });
      }
    };
    const onInput = event => { if (event.isTrusted) heartbeat(); };
    const onStorage = event => { if (event.key === KEY) tick(); };
    const onVisibility = () => { if (document.visibilityState === 'visible') tick(); };
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    for (const event of events) window.addEventListener(event, onInput, { passive: true });
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => {
      ending = true;
      clearInterval(timer);
      for (const event of events) window.removeEventListener(event, onInput);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId, onLogout]);
  if (!warning) return null;
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="mindtrack-idle-title"
      style={{ position: 'fixed', inset: 0, zIndex: 100000, display: 'grid', placeItems: 'center',
        background: 'rgba(8,18,45,.72)', padding: 16 }}>
      <div className="mt23-idle-dialog" style={{ background: '#fff', color: '#10224b', borderRadius: 16, padding: 24,
        width: 'min(100%, 390px)', boxShadow: '0 15px 40px rgba(0,0,0,.3)' }}>
        <h2 id="mindtrack-idle-title">Session expiring soon</h2>
        <p>You will be automatically logged out in {Math.max(1, Math.ceil(remaining / 1000))} seconds due to inactivity.</p>
        <button type="button" className="primary-button" onClick={() => {
          const now = Date.now();
          writeActive(userId, now);
          setRemaining(TIMEOUT_MS); setWarning(false);
          void api('/auth/activity', { method: 'POST' }).catch(() => window.location.replace('/login?session=idle'));
        }}>Stay signed in</button>
      </div>
    </div>
  );
}
