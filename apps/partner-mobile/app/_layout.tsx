import { useEffect, useState, useSyncExternalStore } from 'react';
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
import { configureMaps, applyOlaRequestKey, OfflineNotice, ToastHost, BrandLoading } from '@wag/ui-mobile';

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

  // The opening screen (logo, name, orange bar) runs once after the native splash; the app loads underneath.
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded]);
  useEffect(() => {
    if (!introDone) return;
    // First open after install: ask for notifications, location and camera straight away (once), after the opening screen.
    const t = setTimeout(() => { askFirstRunPermissions(); }, 300);
    return () => clearTimeout(t);
  }, [introDone]);

  if (!fontsLoaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={introDone ? 'dark' : 'light'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="job/[id]" />
          <Stack.Screen name="navigate/[id]" options={{ gestureEnabled: false }} />
        </Stack>
        <OfflineNotice visible={offline} />
        <ToastHost />
        <BrandLoading logo={require('../assets/splash.png')} onDone={() => setIntroDone(true)} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
