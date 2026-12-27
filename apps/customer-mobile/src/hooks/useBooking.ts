import { useState } from 'react';
import { wagApi } from '../lib/api';
import { peekCached, useCached } from '../lib/cached';

const keyOf = (id?: string) => (id ? `booking:${id}` : null);

/**
 * One booking, shared by every page that shows it, so going from one to the other never starts empty. `every` says how
 * often to ask again for its present status (0: only when the page comes into view). It asks only while in view.
 */
export function useBooking(id: string | undefined, every: (booking: any) => number) {
  const key = keyOf(id);
  const [first] = useState(() => (key ? peekCached<any>(key) : undefined));
  // The pace follows the last known status; useCached restarts its clock when it changes.
  const [pace, setPace] = useState(first ? every(first) : 0);
  const { data, failed, refresh, set } = useCached<any>(key, () => wagApi.bookings.get(id!), { pollMs: pace || undefined });
  const wanted = data ? every(data) : 0;
  if (data && wanted !== pace) setPace(wanted);
  return { booking: data ?? null, failed, load: refresh, setBooking: set };
}
