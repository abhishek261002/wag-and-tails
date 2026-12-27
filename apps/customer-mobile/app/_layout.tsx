import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { connectivity } from '@wag/api-client';
import { AppErrorBoundary } from '../src/components/AppErrorBoundary';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { useAuthStore } from '../src/store/auth.store';
import { OpeningScreen } from '../src/components/OpeningScreen';
import { restoreCached } from '../src/lib/cached';
import { warmHome } from '../src/lib/startup';
import { useActiveSearchStore } from '../src/store/activeSearch.store';
import { SearchBanner } from '../src/components/SearchBanner';
import { usePushSetup } from '../src/lib/push';
import { askFirstRunPermissions } from '../src/lib/firstRunPermissions';
import { colors } from '@wag/design-tokens';
import { configureMaps, applyOlaRequestKey, OfflineNotice, ToastHost, enableMotion, releaseMotion } from '@wag/ui-mobile';

// Ola Maps key for map tiles (a public, restricted key); without it maps fall back to OpenStreetMap tiles.
configureMaps({ apiKey: process.env.EXPO_PUBLIC_OLA_MAPS_API_KEY || null });
applyOlaRequestKey();
// Small entrances and press effects. They wait until the opening screen is out of the way.
enableMotion({ hold: true });

SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 160 });

/** Longest the opening screen waits for the server; after that the pages show their own placeholders. */
const LONGEST_WAIT_MS = 2200;

// Expo Router renders this when any screen throws, instead of letting a release build close.
export { AppErrorBoundary as ErrorBoundary };

/** On its own, so that following the open page does not redraw the whole app. */
function PushSetup() {
  usePushSetup();
  return null;
}

export default function RootLayout() {
  const loadFromStorage = useAuthStore((s) => s.loadFromStorage);
  const searching = useActiveSearchStore((s) => !!s.bookingId);
  const offline = useSyncExternalStore(connectivity.subscribe, connectivity.isOffline);
  const [fontsLoaded] = useFonts({
    Inter: Inter_400Regular,
    'Inter-Medium': Inter_500Medium,
    'Inter-SemiBold': Inter_600SemiBold,
    'Inter-Bold': Inter_700Bold,
    PlusJakartaSans: PlusJakartaSans_700Bold,
    'PlusJakartaSans-ExtraBold': PlusJakartaSans_800ExtraBold,
  });

  // The app is drawn under the opening screen once it is known who is signed in and what was on screen last time,
  // and is uncovered once Home has something to show.
  const [known, setKnown] = useState(false);
  const [filled, setFilled] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    (async () => {
      await Promise.all([loadFromStorage(), restoreCached()]).catch(() => {});
      setKnown(true);
      if (useAuthStore.getState().isAuthenticated) await warmHome(LONGEST_WAIT_MS).catch(() => {});
      setFilled(true);
    })();
  }, [loadFromStorage]);
  const drawn = fontsLoaded && known;
  // A moment for the first page to be laid out, so it is not still being built while it is uncovered.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!drawn || !filled) return;
    const t = setTimeout(() => setSettled(true), 200);
    return () => clearTimeout(t);
  }, [drawn, filled]);

  useEffect(() => {
    if (!introDone) return;
    // First open after install: ask for notifications, location and camera straight away (once), after the opening screen.
    const t = setTimeout(() => { askFirstRunPermissions(); }, 300);
    return () => clearTimeout(t);
  }, [introDone]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <StatusBar style={settled ? 'dark' : 'light'} />
        {drawn && (
          <>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas }, animation: Platform.OS === 'android' ? 'ios_from_right' : 'default' }}>
              <Stack.Screen name="index" options={{ animation: 'none' }} />
              <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
            </Stack>
            <PushSetup />
            <SearchBanner />
            <OfflineNotice visible={offline} raised={searching} />
            <ToastHost />
          </>
        )}
        <OpeningScreen ready={settled} onDrawn={hideNative} onFade={releaseMotion} onDone={() => setIntroDone(true)} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const hideNative = () => { SplashScreen.hideAsync().catch(() => {}); };
