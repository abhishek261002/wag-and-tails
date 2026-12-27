import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

type PartnerMode = 'grooming' | 'walking';

interface ModeState {
  mode: PartnerMode;
  /** The partner picked this side themselves, now or an earlier day. */
  chosen: boolean;
  setMode: (mode: PartnerMode) => void;
  /** Reads the side used last time. Called once while the opening screen is up. */
  restore: () => Promise<void>;
  /** Back to the starting state, so the next account to sign in on this phone does not inherit this one's tab. */
  reset: () => void;
}

const MODE_KEY = 'wag_partner_mode';

export const useModeStore = create<ModeState>((set) => ({
  mode: 'grooming',
  chosen: false,

  setMode: (mode) => {
    set({ mode, chosen: true });
    AsyncStorage.setItem(MODE_KEY, mode).catch(() => {});
  },

  restore: async () => {
    const saved = await AsyncStorage.getItem(MODE_KEY).catch(() => null);
    if (saved === 'grooming' || saved === 'walking') set({ mode: saved, chosen: true });
  },

  reset: () => {
    AsyncStorage.removeItem(MODE_KEY).catch(() => {});
    set({ mode: 'grooming', chosen: false });
  },
}));
