import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { router, useSegments } from 'expo-router';
import { wagApi } from './api';
import { getNotifications } from './notifications-module';
import { useAuthStore } from '../store/auth.store';
import { goTab } from './nav';

let registeredToken: string | null = null;

/** True once this phone can receive the server's pushes. */
export const isPushRegistered = () => registeredToken !== null;

// Must match JOB_CHANNEL_ID / JOB_SOUND in the API's notifications.service.ts.
const JOB_CHANNEL_ID = 'job-requests';

// Foreground notifications are shown as a banner too; the inbox is the record.
let handlerSet = false;
function ensureHandler() {
  const Notifications = getNotifications();
  if (handlerSet || !Notifications) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

/**
 * Asks for permission, gets this device's Expo push token and gives it to the API. Every step is
 * best-effort: simulators, web, denied permission and a missing EAS project id simply mean no push, never
 * a crash. Remote push needs a development or production build (not Expo Go on Android).
 */
/** Android 13+ only shows the notification permission prompt once the app has a notification channel. */
export async function ensureChannels(): Promise<void> {
  const Notifications = getNotifications();
  if (Platform.OS !== 'android' || !Notifications) return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Wag & Tails',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
  });
  // New job requests ring with a dog bark. Android fixes a channel's sound when the channel is first created,
  // so the ringtone gets its own channel (the API sends job pushes with channelId 'job-requests').
  await Notifications.setNotificationChannelAsync(JOB_CHANNEL_ID, {
    name: 'New job requests',
    description: 'Rings with a bark when a new grooming or walking request comes in',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'woof.wav',
    vibrationPattern: [0, 400, 200, 400],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
}

export async function registerPush(): Promise<string | null> {
  try {
    const Notifications = getNotifications();
    if (Platform.OS === 'web' || !Notifications) return null;
    ensureHandler();
    await ensureChannels();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return null;

    // Notifications stay with the Expo project that holds the Firebase key, whichever account builds the app.
    const extra = Constants.expoConfig?.extra as any;
    const projectId = extra?.pushProjectId ?? extra?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    if (token === registeredToken) return token;
    await wagApi.auth.registerPushToken(token, Platform.OS === 'ios' ? 'ios' : 'android');
    registeredToken = token;
    return token;
  } catch (err) {
    console.warn('push registration skipped:', (err as Error)?.message);
    return null;
  }
}

/** Called on sign-out so this device stops receiving the previous account's notifications. */
export async function unregisterPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  try {
    await wagApi.client.delete('/auth/push-token', { data: { token } });
  } catch {
    // Signed out already or offline; the API also moves the token when someone else signs in on this device.
  }
}

/** Where a tapped notification should lead. */
export function openNotification(data: Record<string, any> | undefined) {
  const type = String(data?.type ?? '');
  try {
    if (data?.orderId) {
      router.navigate({ pathname: '/store/order/[id]', params: { id: String(data.orderId) } } as any);
      return;
    }
    // Tabs are switched to, never pushed: pushing one stacked a second copy of the whole tab bar, with its own
    // timers and live connection, on every tap, and the app got slower each time.
    if (type.startsWith('commission')) {
      goTab('/(tabs)/earnings');
    } else if (type === 'booking.soon' && data?.bookingId) {
      router.push({ pathname: '/job/[id]', params: { id: String(data.bookingId) } } as any);
    } else {
      // New or direct job requests, walk requests and everything else: the jobs list has the actions.
      goTab('/(tabs)/jobs');
    }
  } catch {
    // Navigation not ready yet (cold start).
  }
}

/** Mount once in the root layout: registers the device after sign-in and routes taps. */
// Taps already acted on. Android can hand the tap that started the app to both the listener and the "last
// notification" check, and keeps answering the latter for as long as the app runs.
const handledTaps = new Set<string>();

export function usePushSetup() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [tapped, setTapped] = useState<{ data?: Record<string, any> } | null>(null);
  // A tap that started the app waits until the app has landed on a real screen: opening one while it is still
  // starting up does the work twice and can leave Back with nowhere to go.
  const segments = useSegments() as string[];
  const ready = !!segments[0] && segments[0] !== '(auth)';

  useEffect(() => {
    if (!tapped || !ready) return;
    setTapped(null);
    openNotification(tapped.data);
  }, [tapped, ready]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const Notifications = getNotifications();
    if (!Notifications) return;
    ensureHandler();
    registerPush();
    const take = (resp: { notification: { request: { identifier: string; content: { data?: unknown } } } }) => {
      const key = resp.notification.request.identifier;
      if (handledTaps.has(key)) return;
      handledTaps.add(key);
      const data = resp.notification.request.content.data as Record<string, any> | undefined;
      setTapped({ data });
      const id = data?.notificationId;
      if (id) wagApi.client.patch(`/notifications/${id}/read`, {}).catch(() => {});
    };
    const sub = Notifications.addNotificationResponseReceivedListener(take);
    // App opened by tapping a notification while it was closed.
    Notifications.getLastNotificationResponseAsync()
      .then((resp) => {
        if (resp) take(resp);
      })
      .catch(() => {});
    return () => sub.remove();
  }, [isAuthenticated]);
}
