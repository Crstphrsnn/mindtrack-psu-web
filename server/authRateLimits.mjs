// Independent budgets keep failed login attempts from blocking registration.
// Keep the existing per-IP limit and window. Login and authenticated resend
// share a budget because both verify passwords. Reset validation and reset
// submission also share a budget. No security checks are bypassed.
export function createAuthRateLimiters(rateLimit) {
  const make = (action) => rateLimit({
    windowMs: 15 * 60_000,
    limit: 12,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(req, res, _next, options) {
      const remainingMs = req.rateLimit?.resetTime instanceof Date
        ? req.rateLimit.resetTime.getTime() - Date.now()
        : options.windowMs;
      const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
      res.status(options.statusCode).json({
        code: 'auth/too-many-requests',
        error: `Too many ${action} attempts. Please try again in about ${minutes} minute(s).`,
      });
    },
  });
  return {
    registration: make('registration'),
    credentials: make('login or verification-resend'),
    recovery: make('password recovery'),
    verification: make('email verification'),
    reset: make('password reset'),
    changePassword: make('password change'),
  };
}
