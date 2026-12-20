/**
 * Local test runs sign in dozens of times a minute: AUTH_LIMITS=off switches the sign-in limits off for them.
 * It has no effect in production.
 */
export const authLimitsOff = () => process.env['AUTH_LIMITS'] === 'off' && process.env['NODE_ENV'] !== 'production';
