import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type Native = {
  isSupported(): boolean;
  isInPip(): boolean;
  setEnabled(on: boolean): Promise<void>;
  enter(): Promise<void>;
};

// Missing on web, iOS and app builds made before this module existed: every call is then a no-op.
const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('WagPip') : null;

export const WagPip = {
  isSupported: () => { try { return !!native?.isSupported(); } catch { return false; } },
  isInPip: () => { try { return !!native?.isInPip(); } catch { return false; } },
  /** While enabled, pressing Home shrinks the app into a floating window instead of hiding it. */
  setEnabled: (on: boolean) => native?.setEnabled(on).catch(() => {}) ?? Promise.resolve(),
  enter: () => native?.enter().catch(() => {}) ?? Promise.resolve(),
};
