/**
 * Push notifications (ADR-0039). The app asks only after the person chose to, from the screen that explains
 * what they get; then the device's Expo push token goes to `PUT /v1/me/push-tokens`. The worker sends the
 * reminders (#237). The token is a device identifier: never logged.
 */
import type { ApiClient } from '@globetrot/api-client';
import { catalogs } from '@globetrot/i18n';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { EAS_PROJECT_ID } from './env';
import { getCurrentLocale } from './i18n';
import { readJson, removeKey, writeJson } from './storage';

const TOKEN_KEY = 'globetrot.push.token';
const ASKED_KEY = 'globetrot.push.asked';
/** The person said yes but this device is not registered yet (it failed, or they signed out): tried again later. */
const PENDING_KEY = 'globetrot.push.pending';

/**
 * `denied`: the person (or the phone's settings) said no. `unregistered`: they said yes, but this device could not
 * be registered (no push service, no connection), so nothing arrives yet. `unavailable`: a simulator.
 */
export type PermissionOutcome = 'granted' | 'denied' | 'unregistered' | 'unavailable';

export async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('reminders', {
    // Shown in the phone's own settings.
    name: catalogs[getCurrentLocale()].mobile.home.channel,
    importance: Notifications.AndroidImportance.DEFAULT,
    lightColor: '#D63F24',
  });
}

export const wasAsked = () => readJson<boolean>(ASKED_KEY, false);
export const markAsked = () => writeJson(ASKED_KEY, true);

export async function permissionGranted(): Promise<boolean> {
  const { granted } = await Notifications.getPermissionsAsync();
  return granted;
}

/** Shows the system prompt (once the person tapped "Turn on"), then registers this device. */
export async function enableNotifications(api: ApiClient): Promise<PermissionOutcome> {
  await markAsked();
  if (!Device.isDevice) return 'unavailable';
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  const result = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!result.granted) return 'denied';
  return (await registerDevice(api)) ? 'granted' : 'unregistered';
}

/**
 * Sends this device's token to the server, and says whether it did. Safe to repeat (the server refreshes it).
 * Getting the token rejects without a push service (an Android build without Firebase, a phone without Google Play
 * services), which has nothing to do with the person's permission.
 */
export async function registerDevice(api: ApiClient): Promise<boolean> {
  try {
    if (!Device.isDevice || !EAS_PROJECT_ID) return false;
    const { data: token } = await Notifications.getExpoPushTokenAsync({
      projectId: EAS_PROJECT_ID,
    });
    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    const { error } = await api.PUT('/v1/me/push-tokens', { body: { token, platform } });
    if (error) throw new Error('push-token');
    await writeJson(TOKEN_KEY, token);
    await removeKey(PENDING_KEY);
    return true;
  } catch {
    await writeJson(PENDING_KEY, true);
    return false;
  }
}

/** When the app opens or someone signs in: finishes a registration that is still to be done. */
export async function retryRegistration(api: ApiClient): Promise<void> {
  if (!(await readJson<boolean>(PENDING_KEY, false))) return;
  if (await permissionGranted()) await registerDevice(api);
}

/** Turned off, or signed out: this device stops receiving the account's notifications. */
export async function forgetPushToken(api: ApiClient): Promise<void> {
  await removeKey(PENDING_KEY);
  const token = await readJson<string | null>(TOKEN_KEY, null);
  if (!token) return;
  const { error } = await api.DELETE('/v1/me/push-tokens/{token}', { params: { path: { token } } });
  if (error) throw new Error('push-token');
  await removeKey(TOKEN_KEY);
}

/**
 * When a session ends with notifications on: the next sign-in registers the device again, since the screen that
 * asks shows only once. Someone who turned them off has neither key, and stays off.
 */
export async function registerOnNextSignIn(): Promise<void> {
  if ((await readJson<string | null>(TOKEN_KEY, null)) !== null) await writeJson(PENDING_KEY, true);
}

/** On sign-out: the account's notifications stop here, and come back with the next sign-in. */
export async function releaseDevice(api: ApiClient): Promise<void> {
  const on =
    (await readJson<boolean>(PENDING_KEY, false)) ||
    (await readJson<string | null>(TOKEN_KEY, null)) !== null;
  try {
    await forgetPushToken(api);
  } finally {
    if (on) await writeJson(PENDING_KEY, true);
  }
}

/** Screens a notification may open (`data.path` from the server); anything else opens the trip home. */
const PATHS = new Set([
  '/(tabs)',
  '/trips',
  '/offer',
  '/settings',
  '/days',
  '/board',
  '/budget',
  '/lists',
  '/people',
]);

export function pathOf(data: unknown): string {
  const path =
    typeof data === 'object' && data !== null ? (data as { path?: unknown }).path : undefined;
  return typeof path === 'string' && PATHS.has(path) ? path : '/(tabs)';
}

/** Shown while the app is open too (a banner, no sound), so a countdown on the day is not missed. */
export function configureForeground() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}
