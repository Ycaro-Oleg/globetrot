/** Shared reads, cached by TanStack Query and cleared on sign-out. */
import { startingCurrency } from '@globetrot/i18n';
import { useQuery } from '@tanstack/react-query';
import { readJson } from './storage';
import { CURRENT_TRIP_KEY } from './funnel';
import { useSession } from './session';

export function useTrips(includeArchived = false) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['trips', includeArchived],
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips', {
        params: { query: includeArchived ? { includeArchived: 'true' } : {} },
      });
      if (error || !data) throw new Error('trips');
      return data.trips;
    },
  });
}

/** The trip the app opens on: the one chosen last on this phone, else the most recent active one. */
export function useCurrentTrip() {
  const trips = useTrips();
  const chosen = useQuery({
    queryKey: ['current-trip-id'],
    queryFn: () => readJson<string | null>(CURRENT_TRIP_KEY, null),
  });
  const list = trips.data ?? [];
  const trip =
    list.find((t) => t.id === chosen.data) ?? list.find((t) => t.status !== 'archived') ?? null;
  return {
    trip,
    loading: trips.isLoading || chosen.isLoading,
    error: trips.error,
    refetch: trips.refetch,
  };
}

export function useMe(enabled = true) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/me');
      if (error || !data) throw new Error('me');
      return data;
    },
  });
}

export function useBilling(enabled = true) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['billing'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/me/billing');
      if (error || !data) throw new Error('billing');
      return data;
    },
  });
}

export function useDestinations(tripId: string | null) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['destinations', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/destinations', {
        params: { path: { id: tripId! } },
      });
      if (error || !data) throw new Error('destinations');
      return data.destinations;
    },
  });
}

/**
 * The person's own currency: what they chose in Settings, else the language's starting currency (ADR-0043). New
 * trips and amounts start in it.
 */
export function useOwnCurrency(locale: string): string {
  const { api } = useSession();
  const preferences = useQuery({
    queryKey: ['preferences'],
    queryFn: async () => (await api.GET('/v1/me/preferences')).data ?? null,
  });
  return preferences.data?.currency ?? startingCurrency(locale);
}
