/**
 * Push notifications (ADR-0039). The app asks only after the person chose to, from the screen that explains
 * what they get; then the device's Expo push token goes to `PUT /v1/me/push-tokens`. The worker sends the
 * reminders (#237). The token is a device identifier: never logged.
 */
import type { ApiClient } from '@globetrot/api-client';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { EAS_PROJECT_ID } from './env';
import { readJson, removeKey, writeJson } from './storage';

const TOKEN_KEY = 'globetrot.push.token';
const ASKED_KEY = 'globetrot.push.asked';

export type PermissionOutcome = 'granted' | 'denied' | 'unavailable';

export async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('reminders', {
    name: 'Reminders',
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
  await registerDevice(api);
  return 'granted';
}

/** Sends this device's token to the server. Safe to repeat (the server refreshes it). */
export async function registerDevice(api: ApiClient): Promise<void> {
  if (!Device.isDevice || !EAS_PROJECT_ID) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const { error } = await api.PUT('/v1/me/push-tokens', { body: { token, platform } });
  if (!error) await writeJson(TOKEN_KEY, token);
}

/** On sign-out: this device stops receiving the account's notifications. */
export async function forgetPushToken(api: ApiClient): Promise<void> {
  const token = await readJson<string | null>(TOKEN_KEY, null);
  if (!token) return;
  await api.DELETE('/v1/me/push-tokens/{token}', { params: { path: { token } } });
  await removeKey(TOKEN_KEY);
}

/** Screens a notification may open (`data.path` from the server); anything else opens the trip home. */
const PATHS = new Set(['/(tabs)', '/trips', '/offer', '/settings']);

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
