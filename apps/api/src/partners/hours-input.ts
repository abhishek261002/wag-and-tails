const DAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A partner's week as sent by the app, or null when any part of it can't be used. An empty list means "no set hours". */
export function workingHours(v: unknown): { day: string; startTime: string; endTime: string }[] | null {
  if (!Array.isArray(v) || v.length > 7) return null;
  const seen = new Set<string>();
  const out = [];
  for (const r of v) {
    const { day, startTime, endTime } = (r ?? {}) as Record<string, unknown>;
    if (typeof day !== 'string' || !DAYS.has(day) || seen.has(day)) return null;
    if (typeof startTime !== 'string' || typeof endTime !== 'string' || !TIME.test(startTime) || !TIME.test(endTime) || endTime <= startTime) return null;
    seen.add(day);
    out.push({ day, startTime, endTime });
  }
  return out;
}
