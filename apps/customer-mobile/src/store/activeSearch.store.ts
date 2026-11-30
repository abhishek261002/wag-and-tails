import { create } from 'zustand';

/** 'slow' is still searching: it has just been long enough to say so and to point at the way out. */
export type SearchPhase = 'searching' | 'slow' | 'found';

interface ActiveSearchState {
  bookingId: string | null;
  petName: string | null;
  phase: SearchPhase;
  partnerName: string | null;
  start: (args: { bookingId: string; petName: string }) => void;
  markFound: (partnerName: string) => void;
  markSlow: () => void;
  dismiss: () => void;
}

// Backs the persistent search banner mounted once in app/_layout.tsx, so a
// customer who just booked a walk is never stuck on a full-screen loader —
// they're free to browse anywhere while this stays visible over every
// screen and updates itself as the booking's status changes.
export const useActiveSearchStore = create<ActiveSearchState>((set) => ({
  bookingId: null,
  petName: null,
  phase: 'searching',
  partnerName: null,

  start: ({ bookingId, petName }) => set({ bookingId, petName, phase: 'searching', partnerName: null }),
  markFound: (partnerName) => set({ phase: 'found', partnerName }),
  markSlow: () => set((s) => (s.phase === 'searching' ? { phase: 'slow' } : {})),
  dismiss: () => set({ bookingId: null, petName: null, phase: 'searching', partnerName: null }),
}));
