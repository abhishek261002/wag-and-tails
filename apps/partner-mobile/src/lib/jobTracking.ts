// Keeps sending the partner's position to the server while a job is live (on the way, arrived, walking/grooming),
// even when the app is in the background: the partner opened Google Maps, took a call or locked the phone.
//
// How: expo-location's location task, run as an Android foreground service. The phone shows a "Sharing your
// location" notification for as long as it runs. Started while the app is on screen, a foreground service only
// needs the normal "While using the app" permission, so we never ask for "Allow all the time"
// (ACCESS_BACKGROUND_LOCATION) and avoid Google Play's background-location review.
//
// It stops when the partner has no live job left (checked on every Jobs/job-screen load and when the app comes
// back to the front), on log-out, and on its own after MAX_RUN_MS as a safety net.
import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';
import { wagApi } from './api';
import { useAuthStore } from '../store/auth.store';

const TASK = 'wag-live-job-location';
const SEND_EVERY_MS = 8000;
const MAX_RUN_MS = 8 * 60 * 60 * 1000;
/** Statuses during which the customer watches the partner on a map. */
export const LIVE_JOB_STATUSES = ['partner_on_the_way', 'arrived', 'in_progress'];

let lastSentAt = 0;
let startedAt = 0;

/** The on-screen watcher calls this after each send, so the background task does not send the same position twice. */
export function noteLocationSent() {
  lastSentAt = Date.now();
}

// Older builds of the app do not contain the native task module; loading it there would crash the app.
// Loaded lazily, a missing module just means no background tracking (the on-screen watcher still works).
let TaskManager: typeof import('expo-task-manager') | null = null;
try {
  TaskManager = require('expo-task-manager');
} catch {
  TaskManager = null;
}

if (TaskManager && Platform.OS !== 'web') {
  try {
    TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
      if (error || !data?.locations?.length) return;
      if (startedAt && Date.now() - startedAt > MAX_RUN_MS) {
        stopJobTracking();
        return;
      }
      if (Date.now() - lastSentAt < SEND_EVERY_MS - 500) return; // the screen's own watcher just sent one
      const fix = data.locations[data.locations.length - 1];
      try {
        // If Android restarted the app just for this task, the sign-in has not been read from storage yet.
        if (!useAuthStore.getState().accessToken) await useAuthStore.getState().loadFromStorage();
        if (!useAuthStore.getState().accessToken) {
          stopJobTracking();
          return;
        }
        const h = fix.coords.heading;
        await wagApi.partner.updateLocation(fix.coords.latitude, fix.coords.longitude, h != null && h >= 0 ? h : undefined);
        lastSentAt = Date.now();
      } catch {
        /* no signal right now: the next fix will try again */
      }
    });
  } catch {
    TaskManager = null;
  }
}

async function isRunning(): Promise<boolean> {
  if (!TaskManager) return false;
  try {
    return await Location.hasStartedLocationUpdatesAsync(TASK);
  } catch {
    return false;
  }
}

/** Starts background sharing. Only works while the app is on screen (Android rule for foreground services). */
export async function startJobTracking(): Promise<void> {
  if (!TaskManager || Platform.OS === 'web' || AppState.currentState !== 'active') return;
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') return;
    if (await isRunning()) return;
    startedAt = Date.now();
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: SEND_EVERY_MS,
      distanceInterval: 15,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.OtherNavigation,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Sharing your location',
        notificationBody: 'The customer can see you on the map until this job is finished.',
        notificationColor: '#F07B2C',
        killServiceOnDestroy: false,
      },
    });
  } catch {
    /* permission revoked, location off, or an older build: on-screen sharing still works */
  }
}

export async function stopJobTracking(): Promise<void> {
  startedAt = 0;
  if (!(await isRunning())) return;
  try {
    await Location.stopLocationUpdatesAsync(TASK);
  } catch {
    /* already stopped */
  }
}

/** Starts or stops background sharing to match the jobs the server says this partner has. */
export async function syncJobTracking(jobs?: { status: string }[]): Promise<void> {
  try {
    const mine = jobs ?? ((await wagApi.partner.getMyJobs()) as { status: string }[]);
    if (mine.some((j) => LIVE_JOB_STATUSES.includes(j.status))) await startJobTracking();
    else await stopJobTracking();
  } catch {
    /* offline: leave it as it is and check again next time */
  }
}
