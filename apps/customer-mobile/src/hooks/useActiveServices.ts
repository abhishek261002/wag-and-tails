import { useMemo } from 'react';
import { wagApi } from '../lib/api';
import { useCached } from '../lib/cached';

const POLL_MS = 12_000;
const NONE: any[] = [];

/** Most urgent first: what the customer is waiting on right now. */
const PRIORITY: Record<string, number> = {
  partner_on_the_way: 0, arrived: 1, in_progress: 2, accepted: 3, assigned: 3, needs_partner: 4, searching_partner: 4, confirmed: 5,
};

/**
 * Every service the customer has that is not finished yet: ongoing (partner on the way, arrived, in progress), being
 * arranged (finding or assigning a partner) and pending (confirmed, waiting for its time). Refreshes every 12 s
 * while the screen is in view; `services` stays the same object until something really changed.
 */
export function useActiveServices() {
  const { data, refresh } = useCached('bookings:upcoming:20', () => wagApi.bookings.list({ scope: 'upcoming', pageSize: 20 }), { pollMs: POLL_MS });
  const services = useMemo(() => (data ? (data.data as any[])
    .filter((b) => b.status in PRIORITY)
    .sort((a, b) => (PRIORITY[a.status] ?? 9) - (PRIORITY[b.status] ?? 9) || new Date(a.scheduledAt ?? 0).getTime() - new Date(b.scheduledAt ?? 0).getTime())
    : NONE), [data]);
  return { services, refresh };
}
