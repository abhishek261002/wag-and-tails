// On the first open after install, ask for every permission the app needs, one system prompt after another,
// the way most apps do: notifications (booking updates), location (finding the address, partners nearby,
// live walk tracking) and camera (pet photos, Dr. Woof). Each is asked only while still "not asked yet", so a
// customer who said no is not asked again here; the screen that needs it still asks in context later.
// Photos from the gallery are not asked: Android's photo picker needs no permission.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { getNotifications } from './notifications-module';
import { ensureChannels } from './push';

const DONE_KEY = 'wag_first_run_permissions_v1';

export async function askFirstRunPermissions(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (await AsyncStorage.getItem(DONE_KEY)) return;
  } catch {
    return;
  }

  const Notifications = getNotifications();
  if (Notifications) {
    try {
      await ensureChannels();
      const { status, canAskAgain } = await Notifications.getPermissionsAsync();
      if (status !== 'granted' && canAskAgain) await Notifications.requestPermissionsAsync();
    } catch { /* not available on this device */ }
  }
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status === 'undetermined') await Location.requestForegroundPermissionsAsync();
  } catch { /* not available on this device */ }
  try {
    const { status } = await ImagePicker.getCameraPermissionsAsync();
    if (status === 'undetermined') await ImagePicker.requestCameraPermissionsAsync();
  } catch { /* not available on this device */ }

  AsyncStorage.setItem(DONE_KEY, '1').catch(() => {});
}
