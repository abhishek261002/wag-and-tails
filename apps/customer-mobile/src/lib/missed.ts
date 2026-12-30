const FINDING = ['needs_partner', 'searching_partner'];

/** Nobody accepted, and the booked time has already gone by: "looking for a partner" would no longer be true. */
export function missedTime(b: { status?: string; scheduledAt?: string | Date | null; partnerId?: string | null; deskGroomer?: string | null } | null | undefined, now = Date.now()): boolean {
  if (!b?.scheduledAt || b.partnerId || b.deskGroomer || !FINDING.includes(b.status ?? '')) return false;
  return new Date(b.scheduledAt).getTime() < now;
}

export const MISSED_LABEL = 'Not accepted in time';
export const MISSED_TEXT = 'Nobody could take this booking in time';
