import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

type PartnerMode = 'grooming' | 'walking';

interface ModeState {
  mode: PartnerMode;
  isOnline: boolean;
  setMode: (mode: PartnerMode) => Promise<void>;
  setOnline: (online: boolean) => void;
  /** Back to the starting state, so the next account to sign in on this phone does not inherit this one's tab. */
  reset: () => void;
}

const MODE_KEY = 'wag_partner_mode';

export const useModeStore = create<ModeState>((set, get) => ({
  mode: 'grooming',
  isOnline: false,

  setMode: async (mode) => {
    await AsyncStorage.setItem(MODE_KEY, mode);
    set({ mode });
  },

  setOnline: (online) => set({ isOnline: online }),

  reset: () => {
    AsyncStorage.removeItem(MODE_KEY).catch(() => {});
    set({ mode: 'grooming', isOnline: false });
  },
}));
