// The walked path of a dog walk, built from the walker's live location (sent every few seconds while the walk runs).
// Pure: no database. GPS is noisy, so tiny wobbles while standing still are not counted as walking, and a fix that
// would mean moving faster than a person can is treated as a bad reading and dropped.

export interface TrackPoint { lat: number; lng: number; at: number }

/** Below this, a new fix is GPS wobble around the same spot: not stored, not counted. */
export const MIN_STEP_M = 4;
/** About 43 km/h: faster than any walker; such a jump is a bad GPS fix. */
export const MAX_SPEED_MPS = 12;

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * What to do with a new fix, given the last stored one. `keep` = store it as part of the path; `meters` = how far the
 * walk grew. The first fix of a walk is always kept (it is where the walk started).
 */
export function nextStep(last: TrackPoint | null, next: TrackPoint): { keep: boolean; meters: number } {
  if (!last) return { keep: true, meters: 0 };
  const m = metersBetween(last, next);
  if (m < MIN_STEP_M) return { keep: false, meters: 0 };
  const seconds = Math.max(1, (next.at - last.at) / 1000);
  if (m / seconds > MAX_SPEED_MPS) return { keep: false, meters: 0 };
  return { keep: true, meters: m };
}

/** At most `max` points, always keeping the first and the last, evenly spread in between (a long walk's path for a map). */
export function thin<T>(points: T[], max: number): T[] {
  if (points.length <= max || max < 2) return points;
  const out: T[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]!);
  return out;
}
