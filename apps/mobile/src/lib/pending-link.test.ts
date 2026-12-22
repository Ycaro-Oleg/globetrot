import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { redirectSystemPath } from '../app/+native-intent';
import {
  invitePath,
  PENDING_LINK_MS,
  savePendingLink,
  sharedPath,
  takePendingLink,
} from './pending-link';

const mockOpenBrowser = jest.fn(async () => ({ type: 'opened' }));
jest.mock('expo-web-browser', () => ({
  openBrowserAsync: (...args: unknown[]) => mockOpenBrowser(...(args as [])),
}));

const ID = 'AbCdEfGhIjKlMnOpQrSt_-';

beforeEach(async () => {
  await takePendingLink();
  jest.clearAllMocks();
});

describe('a link opened before there is an account', () => {
  it('comes back once', async () => {
    await savePendingLink(sharedPath(ID));
    expect(await takePendingLink()).toBe(`/t/${ID}`);
    expect(await takePendingLink()).toBeNull();
  });

  it('keeps an invite in secure storage only', async () => {
    await savePendingLink(invitePath(ID));
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
    expect(JSON.stringify((AsyncStorage.setItem as jest.Mock).mock.calls)).not.toContain(ID);
    expect(await takePendingLink()).toBe(`/app/invite/${ID}`);
  });

  it('keeps the last link, whichever kind it is', async () => {
    await savePendingLink(invitePath(ID));
    await savePendingLink(sharedPath(ID));
    expect(await takePendingLink()).toBe(`/t/${ID}`);
  });

  it('forgets it after a day', async () => {
    await savePendingLink(sharedPath(ID), 1000);
    expect(await takePendingLink(1000 + PENDING_LINK_MS)).toBeNull();
  });

  it('ignores any other address', async () => {
    for (const path of ['/settings', 'https://example.com', `/t/${ID}/story`, '/app/invite/short'])
      await savePendingLink(path);
    expect(await takePendingLink()).toBeNull();
  });

  it('never blocks the person when the phone cannot store it', async () => {
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keystore'));
    await expect(savePendingLink(invitePath(ID))).resolves.toBeUndefined();
    expect(await takePendingLink()).toBeNull();
  });
});

describe('links from outside', () => {
  it('hands the stories image back to the browser', () => {
    const story = `https://globetrot.com.br/t/${ID}/story`;
    expect(redirectSystemPath({ path: story, initial: true })).toBe('/');
    expect(redirectSystemPath({ path: `globetrot://t/${ID}/story`, initial: false })).toBeNull();
    expect(mockOpenBrowser).toHaveBeenCalledTimes(2);
    expect(mockOpenBrowser).toHaveBeenCalledWith(expect.stringMatching(/\/t\/[\w-]{22}\/story$/));
  });

  it('leaves the screens alone', () => {
    for (const path of [
      `https://globetrot.com.br/t/${ID}?lang=pt-BR`,
      `https://globetrot.com.br/app/invite/${ID}`,
      '/',
    ])
      expect(redirectSystemPath({ path, initial: true })).toBe(path);
    expect(mockOpenBrowser).not.toHaveBeenCalled();
  });
});

describe('the Android link patterns', () => {
  // Android's simple glob: `.` is any character and the whole path must match.
  const config = jest.requireActual('../../app.config').default({ config: {} });
  const [filter] = config.android.intentFilters;
  const opens = (path: string) =>
    filter.data.some(({ pathPattern }: { pathPattern: string }) =>
      new RegExp(`^${pathPattern}$`).test(path),
    );

  it('covers itineraries and invites, and nothing else', () => {
    expect(filter.autoVerify).toBe(true);
    expect(opens(`/t/${ID}`)).toBe(true);
    expect(opens(`/app/invite/${ID}`)).toBe(true);
    for (const path of [`/t/${ID}/story`, '/t/', '/app/trips', '/', '/pricing'])
      expect(opens(path)).toBe(false);
  });
});
