import { useEffect, useSyncExternalStore } from 'react';
import { connectivity } from '@wag/api-client';
import { AppErrorBoundary } from '../src/components/AppErrorBoundary';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { useAuthStore } from '../src/store/auth.store';
import { usePushSetup } from '../src/lib/push';
import { askFirstRunPermissions } from '../src/lib/firstRunPermissions';
// Registers the background location task at start-up; Android may start the app just to run it.
import { syncJobTracking } from '../src/lib/jobTracking';
import { AppState } from 'react-native';
import { colors } from '@wag/design-tokens';
import { configureMaps, applyOlaRequestKey, OfflineNotice } from '@wag/ui-mobile';

// Ola Maps key for map tiles (a public, restricted key); without it maps fall back to OpenStreetMap tiles.
configureMaps({ apiKey: process.env.EXPO_PUBLIC_OLA_MAPS_API_KEY || null });
applyOlaRequestKey();

SplashScreen.preventAutoHideAsync().catch(() => {});

// Expo Router renders this when any screen throws, instead of letting a release build close.
export { AppErrorBoundary as ErrorBoundary };

export default function RootLayout() {
  const { loadFromStorage } = useAuthStore();
  usePushSetup();
  const offline = useSyncExternalStore(connectivity.subscribe, connectivity.isOffline);
  // Without these, every `fontFamily: 'Inter'` in this app silently fell
  // back to the system font — the partner app was the only surface never
  // loading the brand faces.
  const [fontsLoaded] = useFonts({
    Inter: Inter_400Regular,
    'Inter-Medium': Inter_500Medium,
    'Inter-SemiBold': Inter_600SemiBold,
    'Inter-Bold': Inter_700Bold,
    PlusJakartaSans: PlusJakartaSans_700Bold,
    'PlusJakartaSans-ExtraBold': PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    loadFromStorage();
  }, []);

  // Each time the app comes back to the front, match background location sharing to the partner's live jobs
  // (a job may have finished or been cancelled while the app was away).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && useAuthStore.getState().isAuthenticated) syncJobTracking();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!fontsLoaded) return;
    SplashScreen.hideAsync().catch(() => {});
    // First open after install: ask for notifications, location and camera straight away (once).
    const t = setTimeout(() => { askFirstRunPermissions(); }, 600);
    return () => clearTimeout(t);
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="job/[id]" />
          <Stack.Screen name="navigate/[id]" options={{ gestureEnabled: false }} />
        </Stack>
        <OfflineNotice visible={offline} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
