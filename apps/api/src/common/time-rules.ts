/**
 * Local test runs book walks at any hour and finish jobs booked for next week: TIME_RULES=off lets them. Never on the
 * live server, which runs with NODE_ENV=production.
 */
export const timeRulesOff = () => process.env['TIME_RULES'] === 'off' && process.env['NODE_ENV'] !== 'production';
