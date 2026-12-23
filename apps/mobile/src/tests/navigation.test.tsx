import { act, render, waitFor } from '@testing-library/react-native';
import { router, useSegments } from 'expo-router';
import RootLayout from '../app/_layout';

let mockStatus = 'signedIn';
const mockApi = { GET: jest.fn(async () => ({ error: { code: 'NOT_FOUND' } })) };
let mockResponse: unknown = null;
jest.mock('../lib/intl-polyfills', () => ({}));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: false })),
  useLastNotificationResponse: () => mockResponse,
  clearLastNotificationResponse: jest.fn(() => {
    mockResponse = null;
  }),
}));
// The real one draws nothing until the phone has measured itself.
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
// Days of keeping the cache would hold the test run open.
jest.mock('../lib/offline', () => ({
  ...jest.requireActual('../lib/offline'),
  OFFLINE_MAX_AGE: 1000,
}));
jest.mock('../lib/session', () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({ status: mockStatus, api: mockApi }),
}));

const at = (...segments: string[]) => jest.mocked(useSegments).mockReturnValue(segments as never);

beforeEach(() => {
  jest.clearAllMocks();
  mockStatus = 'signedIn';
  mockResponse = null;
});

it('opens the screen of the notification that started the app only after the tabs are there', async () => {
  mockResponse = { notification: { request: { content: { data: { path: '/budget' } } } } };
  at();
  const app = await render(<RootLayout />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  expect(router.push).not.toHaveBeenCalled();
  at('(tabs)');
  await app.rerender(<RootLayout />);
  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/budget'));
});

it('leaves a trip screen for the sign-in when the session ended elsewhere', async () => {
  mockStatus = 'signedOut';
  at('budget');
  await render(<RootLayout />);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/sign-in'));
});

it.each([['settings'], ['t', '[slug]'], ['onboarding'], ['(tabs)']])(
  'stays where it is signed out on %s',
  async (...segments) => {
    mockStatus = 'signedOut';
    at(...segments);
    await render(<RootLayout />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(router.replace).not.toHaveBeenCalled();
  },
);
