// Preserve an authorized user's deep link across a full-page refresh or re-login.
// Never redirect to an external origin, and never allow a login return path to be
// an authentication, password-reset, or public confirmation page.
const ALLOWED_ROUTES = new Set([
  '/dashboard', '/assessment', '/monitoring', '/notifications', '/consultations',
  '/referrals', '/feedback', '/profile', '/user-profiles', '/history', '/cases',
  '/counseling-requests', '/individual-inventory', '/transfers', '/schedule',
  '/accounts', '/reports'
]);

export function safeReturnRoute(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/dashboard';
  try {
    const parsed = new URL(value, 'https://mindtrack.invalid');
    if (parsed.origin !== 'https://mindtrack.invalid' || !ALLOWED_ROUTES.has(parsed.pathname)) return '/dashboard';
    return parsed.pathname + parsed.search + parsed.hash;
  } catch { return '/dashboard'; }
}

export function makeReturnToLoginPath(location) {
  const requested = String(location?.pathname || '') + String(location?.search || '') + String(location?.hash || '');
  return '/login?next=' + encodeURIComponent(safeReturnRoute(requested));
}
