import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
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
import { SearchBanner } from '../src/components/SearchBanner';
import { usePushSetup } from '../src/lib/push';
import { askFirstRunPermissions } from '../src/lib/firstRunPermissions';
import { colors } from '@wag/design-tokens';
import { configureMaps, applyOlaRequestKey, OfflineNotice, ToastHost, BrandLoading, enableMotion, releaseMotion } from '@wag/ui-mobile';

// Ola Maps key for map tiles (a public, restricted key); without it maps fall back to OpenStreetMap tiles.
configureMaps({ apiKey: process.env.EXPO_PUBLIC_OLA_MAPS_API_KEY || null });
applyOlaRequestKey();
// Small entrances and press effects. They wait until the opening screen is out of the way.
enableMotion({ hold: true });

SplashScreen.preventAutoHideAsync().catch(() => {});

// Expo Router renders this when any screen throws, instead of letting a release build close.
export { AppErrorBoundary as ErrorBoundary };

export default function RootLayout() {
  const { loadFromStorage } = useAuthStore();
  usePushSetup();
  const offline = useSyncExternalStore(connectivity.subscribe, connectivity.isOffline);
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
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas }, animation: Platform.OS === 'android' ? 'slide_from_right' : 'default' }}>
          <Stack.Screen name="(auth)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
        </Stack>
        <SearchBanner />
        <OfflineNotice visible={offline} />
        <ToastHost />
        <BrandLoading logo={require('../assets/splash.png')} onFade={releaseMotion} onDone={() => setIntroDone(true)} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
