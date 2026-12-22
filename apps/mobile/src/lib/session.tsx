/**
 * The signed-in state. The bearer token lives in the phone's secure storage (Keychain / Keystore), never in
 * plain storage or logs. Signing out ends the session on the server, forgets this device's push token and wipes
 * the token here.
 */
import type { ApiClient } from '@globetrot/api-client';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createAppApi } from './api';
import { createAuthApi, type AuthApi } from './auth';
import { API_ORIGIN } from './env';
import { getCurrentLocale } from './i18n';
import { registerOnNextSignIn, releaseDevice } from './notifications';
import { clearOffline } from './offline';
import { forget as forgetPurchases } from './purchases';
import { dropRoutes, sendRoutes } from './route-store';
import { secureDelete, secureGet, secureSet } from './secure-storage';

const TOKEN_KEY = 'globetrot.session';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface SessionState {
  status: Status;
  api: ApiClient;
  auth: AuthApi;
  /** Stores a token a sign-in or sign-up returned. */
  start: (token: string) => Promise<void>;
  /** The bearer header, for requests outside the typed client (photo uploads and images). Read when used. */
  authHeaders: () => Record<string, string>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionState | null>(null);

/** The token in memory for the API's fetch (read at request time, never during render). One app, one session. */
const token: { current: string | null } = { current: null };

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');

  const clear = useCallback(async () => {
    token.current = null;
    dropRoutes();
    await secureDelete(TOKEN_KEY);
    await registerOnNextSignIn().catch(() => undefined);
    queryClient.clear();
    await clearOffline();
    setStatus('signedOut');
  }, [queryClient]);

  const api = useMemo(
    () =>
      createAppApi(
        () => token.current,
        () => void clear(),
      ),
    [clear],
  );
  const auth = useMemo(() => createAuthApi(API_ORIGIN, getCurrentLocale), []);

  useEffect(() => {
    void secureGet(TOKEN_KEY)
      // The Keystore can lose its key (a restored backup, a changed screen lock): start signed out, never stuck.
      .catch(async () => {
        await secureDelete(TOKEN_KEY).catch(() => undefined);
        return null;
      })
      .then((stored) => {
        token.current = stored;
        setStatus(stored ? 'signedIn' : 'signedOut');
      });
  }, []);

  const value = useMemo<SessionState>(
    () => ({
      status,
      api,
      auth,
      async start(next) {
        token.current = next;
        await secureSet(TOKEN_KEY, next);
        setStatus('signedIn');
      },
      authHeaders: () =>
        token.current
          ? { authorization: `Bearer ${token.current}` }
          : ({} as Record<string, string>),
      async signOut() {
        const current = token.current;
        if (current) {
          await sendRoutes();
          await releaseDevice(api).catch(() => undefined);
          await forgetPurchases();
          await auth.signOut(current).catch(() => undefined);
        }
        await clear();
      },
    }),
    [status, api, auth, clear],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}
