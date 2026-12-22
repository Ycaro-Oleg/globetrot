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
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import Constants from 'expo-constants';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SnackbarProvider } from '../components/snackbar';
import { LocaleProvider } from '../lib/i18n';
import { configureForeground, pathOf } from '../lib/notifications';
import {
  clearOffline,
  OFFLINE_MAX_AGE,
  persister,
  setOfflineAllowed,
  shouldKeep,
} from '../lib/offline';
import { identify } from '../lib/purchases';
import { useBilling, useMe } from '../lib/queries';
import { SessionProvider, useSession } from '../lib/session';
import { ThemeProvider, useTheme } from '../lib/theme';

void SplashScreen.preventAutoHideAsync();
configureForeground();

function Navigation() {
  const theme = useTheme();
  const { status } = useSession();
  const [fontsLoaded, fontsFailed] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    JetBrainsMono_500Medium,
  });
  // The system's font is better than a splash screen that never leaves.
  const ready = (fontsLoaded || fontsFailed !== null) && status !== 'loading';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  // Store purchases belong to the signed-in account: RevenueCat knows it by our user id (ADR-0042).
  const me = useMe(status === 'signedIn');
  // Offline reading follows the plan (ADR-0027): nothing is kept on the free plan.
  const billing = useBilling(status === 'signedIn');
  useEffect(() => {
    setOfflineAllowed(billing.data?.access);
    if (billing.data?.access === 'free') void clearOffline();
  }, [billing.data?.access]);
  useEffect(() => {
    if (me.data?.id) void identify(me.data.id);
  }, [me.data?.id]);
  // A tap on a notification opens the screen it names, once signed in.
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || status !== 'signedIn' || !response) return;
    router.push(pathOf(response.notification.request.content.data) as '/(tabs)');
  }, [ready, status, response]);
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
