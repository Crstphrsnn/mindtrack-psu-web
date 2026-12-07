// Client and server must use the same timeout. Server-side session expiry is authoritative.
export function idleTimeoutMinutes(value = 15) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 5 && n <= 60 ? Math.floor(n) : 15;
}
export const IDLE_WARNING_MS = 60_000;
