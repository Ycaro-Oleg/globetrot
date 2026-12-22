import '../lib/intl-polyfills';
import {
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
} from '@expo-google-fonts/instrument-sans';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { focusManager, QueryClient, useIsRestoring, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import Constants from 'expo-constants';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { router, Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SnackbarProvider } from '../components/snackbar';
import { startAt } from '../lib/enter-app';
import { LocaleProvider } from '../lib/i18n';
import { configureForeground, pathOf, retryRegistration } from '../lib/notifications';
import { OFFLINE_MAX_AGE, persister, rememberAccess, shouldKeep } from '../lib/offline';
import { catchUp, identify } from '../lib/purchases';
import { useBilling, useMe } from '../lib/queries';
import { SessionProvider, useSession } from '../lib/session';
import { ThemeProvider, useTheme } from '../lib/theme';
import { isPaid } from '../lib/use-store';

void SplashScreen.preventAutoHideAsync();
configureForeground();
// Coming back to the app refreshes what is on screen, as a browser tab does.
AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));

/** Screens over the tabs that show the account's data. (Settings says goodbye by itself.) */
const PRIVATE = new Set(['trips', 'board', 'days', 'budget', 'lists', 'people', 'pip']);

function Navigation() {
  const theme = useTheme();
  const { status, api } = useSession();
  // The copy kept on the phone is read before the first screen, so a trip is never drawn as missing.
  const restoring = useIsRestoring();
  const [fontsLoaded, fontsFailed] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    JetBrainsMono_500Medium,
  });
  // The system's font is better than a splash screen that never leaves.
  const ready = (fontsLoaded || fontsFailed !== null) && status !== 'loading' && !restoring;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  // Store purchases belong to the signed-in account: RevenueCat knows it by our user id (ADR-0042).
  const me = useMe(status === 'signedIn');
  // Offline reading follows the plan (ADR-0027). Without an answer (no connection) the last one known stays.
  const billing = useBilling(status === 'signedIn');
  useEffect(() => {
    if (billing.data) void rememberAccess(billing.data);
  }, [billing.data]);
  const queryClient = useQueryClient();
  const userId = me.data?.id;
  const access = billing.data?.access;
  useEffect(() => {
    if (!userId) return;
    void identify(userId);
    // Only a fresh answer can say the account has no plan: the copy kept on the phone may be older than the purchase.
    if (!access || billing.isFetching) return;
    void catchUp(api, userId, isPaid(access)).then((changed) => {
      if (changed) void queryClient.invalidateQueries({ queryKey: ['billing'] });
    });
  }, [userId, access, billing.isFetching, api, queryClient]);
  useEffect(() => {
    if (status === 'signedIn') void retryRegistration(api).catch(() => undefined);
  }, [status, api]);
  const screen: string | undefined = useSegments()[0];
  // The session ended elsewhere: the tabs go to the sign-in by themselves, what is open over them has to be left.
  useEffect(() => {
    if (ready && status === 'signedOut' && screen && PRIVATE.has(screen)) startAt('/sign-in');
  }, [ready, status, screen]);
  // A tap on a notification opens the screen it names, once signed in, and only once. When the tap opened the app,
  // the first stop (`index`) still replaces every screen with the tabs, so it waits for that.
  const settled = screen !== undefined;
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !settled || status !== 'signedIn' || !response) return;
    const path = pathOf(response.notification.request.content.data);
    Notifications.clearLastNotificationResponse();
    if (path === '/(tabs)') router.dismissTo('/(tabs)');
    else router.push(path as '/(tabs)');
  }, [ready, settled, status, response]);
  if (!ready) return null;
  return (
    <>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.color.page } }}
      >
        <Stack.Screen name="offer" options={{ animation: 'fade' }} />
        <Stack.Screen name="notifications" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, staleTime: 30_000, gcTime: OFFLINE_MAX_AGE } },
      }),
  );
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister,
            maxAge: OFFLINE_MAX_AGE,
            buster: Constants.expoConfig?.version ?? '0',
            dehydrateOptions: { shouldDehydrateQuery: shouldKeep },
          }}
        >
          <ThemeProvider>
            <LocaleProvider>
              <SessionProvider>
                <SnackbarProvider>
                  <Navigation />
                </SnackbarProvider>
              </SessionProvider>
            </LocaleProvider>
          </ThemeProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
