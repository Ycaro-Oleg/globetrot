import type { ApiClient } from '@globetrot/api-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  enableNotifications,
  forgetPushToken,
  pathOf,
  registerOnNextSignIn,
  releaseDevice,
  retryRegistration,
} from './notifications';

const mockGranted = jest.fn(async () => ({ granted: true }));
const mockToken = jest.fn(async () => ({ data: 'ExponentPushToken[test]' }));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: () => mockGranted(),
  requestPermissionsAsync: () => mockGranted(),
  getExpoPushTokenAsync: () => mockToken(),
}));
jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('./env', () => ({ API_ORIGIN: 'https://example.test', EAS_PROJECT_ID: 'project' }));

const PUT = jest.fn(async () => ({ data: {} }) as { data?: object; error?: object });
const api = { PUT, DELETE: jest.fn(async () => ({})) } as unknown as ApiClient;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe('pathOf', () => {
  it('opens only screens the app knows', () => {
    for (const path of ['/trips', '/days', '/board', '/budget', '/people'])
      expect(pathOf({ path })).toBe(path);
    expect(pathOf({ path: 'https://evil.example' })).toBe('/(tabs)');
    expect(pathOf(null)).toBe('/(tabs)');
  });
});

describe('turning notifications on', () => {
  it('registers the device', async () => {
    expect(await enableNotifications(api)).toBe('granted');
    expect(PUT).toHaveBeenCalledWith('/v1/me/push-tokens', expect.anything());
  });

  it('says "denied" only when the person or the phone said no', async () => {
    mockGranted.mockResolvedValue({ granted: false });
    expect(await enableNotifications(api)).toBe('denied');
    mockGranted.mockResolvedValue({ granted: true });
    expect(mockToken).not.toHaveBeenCalled();
  });

  it('tells a device that could not be registered apart, and finishes it when the app opens', async () => {
    mockToken.mockRejectedValueOnce(new Error('Default FirebaseApp is not initialized'));
    expect(await enableNotifications(api)).toBe('unregistered');
    await retryRegistration(api);
    expect(PUT).toHaveBeenCalledTimes(1);
    await retryRegistration(api);
    expect(PUT).toHaveBeenCalledTimes(1);
  });

  it('does not try again after the person turned them off', async () => {
    PUT.mockResolvedValueOnce({ error: { code: 'INTERNAL' } });
    expect(await enableNotifications(api)).toBe('unregistered');
    await forgetPushToken(api);
    await retryRegistration(api);
    expect(PUT).toHaveBeenCalledTimes(1);
  });

  it('comes back with the next sign-in after a sign-out or an ended session', async () => {
    await enableNotifications(api);
    await releaseDevice(api);
    expect(api.DELETE).toHaveBeenCalledTimes(1);
    await retryRegistration(api);
    expect(PUT).toHaveBeenCalledTimes(2);
    await registerOnNextSignIn();
    await retryRegistration(api);
    expect(PUT).toHaveBeenCalledTimes(3);
  });

  it('stays off across a sign-out for someone who turned it off', async () => {
    await enableNotifications(api);
    await forgetPushToken(api);
    await releaseDevice(api);
    await registerOnNextSignIn();
    await retryRegistration(api);
    expect(PUT).toHaveBeenCalledTimes(1);
  });
});
