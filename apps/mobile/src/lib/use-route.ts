/**
 * The board's state: the trip's stops, edits with undo, and saving the whole route once the person pauses
 * (`PUT /v1/trips/{id}/destinations`). What is waiting is sent at once when the app goes to the background or the
 * screen closes. A newly stamped visa comes back with the save.
 */
import type { ApiClient } from '@globetrot/api-client';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useTranslations } from 'use-intl';
import { useSnackbar } from '../components/snackbar';
import { useDestinations } from './queries';
import { toBody, toStop, type Stop } from './route';
import { NO_ROUTE, RouteStore } from './route-store';
import { useSession } from './session';

/** One store per trip, kept while it has something to save, whatever screen is open. */
const stores = new WeakMap<QueryClient, Map<string, RouteStore>>();

function storeFor(queryClient: QueryClient, api: ApiClient, tripId: string): RouteStore {
  const byTrip = stores.get(queryClient) ?? new Map<string, RouteStore>();
  stores.set(queryClient, byTrip);
  const existing = byTrip.get(tripId);
  if (existing) return existing;
  const store = new RouteStore(
    async (stops) => {
      const { data, error, response } = await api.PUT('/v1/trips/{id}/destinations', {
        params: { path: { id: tripId } },
        body: { destinations: toBody(stops) as never },
      });
      // A busy or failing server is worth another try; a refusal is not (the person can still ask for one).
      if (error || !data)
        return { ok: false, retry: response.status >= 500 || response.status === 429 };
      // The other screens read the route from the cache: give them the saved one, not an older answer on its way.
      await queryClient.cancelQueries({ queryKey: ['destinations', tripId] });
      queryClient.setQueryData(['destinations', tripId], data.destinations);
      // The days are the route's nights, so they are asked for again.
      void queryClient.invalidateQueries({ queryKey: ['day-places', tripId] });
      const stamped = data.stampedVisas.map((visa) => visa.countryCode);
      if (stamped.length > 0) void queryClient.invalidateQueries({ queryKey: ['visas'] });
      return { ok: true, stamped };
    },
    () => {
      if (byTrip.get(tripId) === store) byTrip.delete(tripId);
    },
  );
  byTrip.set(tripId, store);
  return store;
}

const nothing = () => () => {};
const noRoute = () => NO_ROUTE;

export function useRoute(tripId: string | null) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { show } = useSnackbar();
  const t = useTranslations('mobile');
  const loaded = useDestinations(tripId);
  const store = useMemo(
    () => (tripId ? storeFor(queryClient, api, tripId) : null),
    [api, queryClient, tripId],
  );
  const state = useSyncExternalStore(store?.subscribe ?? nothing, store?.getState ?? noRoute);
  // What the server has, until the person edits: then their edits are the truth (and are saved).
  const base = useMemo(
    () => (loaded.data ? loaded.data.map((row) => toStop(row as Stop)) : null),
    [loaded.data],
  );
  useEffect(() => {
    if (base) store?.load(base);
  }, [base, store]);

  useEffect(() => {
    if (!store) return;
    // Out of the app: send before the system freezes us. Back in it: try again what did not go through.
    const subscription = AppState.addEventListener('change', () => void store.flush());
    return () => subscription.remove();
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const say = () =>
      show({
        message: t('board.saveFailed'),
        action: { label: t('common.retry'), onPress: send },
      });
    const send = () => void store.flush().then((ok) => (ok ? undefined : say()));
    return send;
  }, [show, store, t]);

  return {
    stops: state.edited ?? base ?? [],
    /** Nothing to show yet; `failed` when it could not be read at all. */
    loading: !state.edited && !base && !loaded.isError,
    failed: !state.edited && !base && loaded.isError,
    /** Old data is on the screen and the server did not answer. */
    stale: Boolean(base) && loaded.isError,
    refetch: loaded.refetch,
    change: store?.change ?? (() => []),
    undo: store?.undo ?? (() => []),
    canUndo: state.canUndo,
    save: state.save,
    flush: store?.flush ?? (async () => true),
    seal: store?.seal ?? (() => {}),
    stamped: state.stamped,
    clearStamped: store?.clearStamped ?? (() => {}),
  };
}

export type RouteEdits = ReturnType<typeof useRoute>;
