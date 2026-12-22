/** Searching for a place as the person types: one request per pause, and why it failed when it does. */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useLocale } from './i18n';
import { useSession } from './session';

export const SEARCH_DELAY = 300;

export type PlacesState = 'idle' | 'searching' | 'found' | 'nothing' | 'offline' | 'busy' | 'down';

class SearchError extends Error {
  constructor(readonly reason: 'offline' | 'busy' | 'down') {
    super(reason);
  }
}

export function usePlaces(typed: string) {
  const { api } = useSession();
  const { locale } = useLocale();
  const wanted = typed.trim();
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setAsked(wanted), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [wanted]);
  const active = wanted.length >= 2;
  const search = useQuery({
    queryKey: ['places', asked, locale],
    enabled: active && asked.length >= 2,
    // The answer is on the screen at once; "Try again" is the person's.
    retry: false,
    queryFn: async () => {
      const { data, error, response } = await api
        .GET('/v1/places/search', {
          params: { query: { query: asked.slice(0, 100), language: locale } },
        })
        .catch(() => {
          throw new SearchError('offline');
        });
      if (error || !data) throw new SearchError(response.status === 429 ? 'busy' : 'down');
      return data.places;
    },
  });
  const settled = asked === wanted && !search.isFetching;
  const state: PlacesState = !active
    ? 'idle'
    : !settled
      ? 'searching'
      : search.error
        ? search.error instanceof SearchError
          ? search.error.reason
          : 'down'
        : search.data?.length
          ? 'found'
          : 'nothing';
  return {
    state,
    places: active && settled && !search.error ? (search.data ?? []) : [],
    retry: () => void search.refetch(),
  };
}

export type FoundPlace = ReturnType<typeof usePlaces>['places'][number];
