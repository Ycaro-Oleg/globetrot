/**
 * The board's state: the trip's stops, edits with undo, and saving the whole route once the person pauses
 * (`PUT /v1/trips/{id}/destinations`). A newly stamped visa comes back with the save.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useDestinations } from './queries';
import { pushHistory, toStop, type Stop } from './route';
import { useSession } from './session';

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

export function useRoute(tripId: string | null) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const loaded = useDestinations(tripId);
  // What the server has, until the person edits: then their edits are the truth (and are saved).
  const base = useMemo(
    () => (loaded.data ? loaded.data.map((row) => toStop(row as Stop)) : null),
    [loaded.data],
  );
  const [edited, setEdited] = useState<readonly Stop[] | null>(null);
  const stops = edited ?? base;
  const [history, setHistory] = useState<(readonly Stop[])[]>([]);
  const [save, setSave] = useState<SaveState>('idle');
  const [stamped, setStamped] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persist = useCallback(
    (next: readonly Stop[]) => {
      if (!tripId) return;
      if (timer.current) clearTimeout(timer.current);
      setSave('saving');
      timer.current = setTimeout(() => {
        void api
          .PUT('/v1/trips/{id}/destinations', {
            params: { path: { id: tripId } },
            body: {
              destinations: next.map((s) => ({
                ...s,
                spots: [...s.spots],
                todos: [...s.todos],
                photos: [...s.photos],
              })) as never,
            },
          })
          .then(({ data, error }) => {
            if (error || !data) return setSave('failed');
            setSave('saved');
            const visas = (data as { stampedVisas?: { countryCode: string }[] }).stampedVisas ?? [];
            if (visas.length > 0) setStamped(visas.map((v) => v.countryCode));
            void queryClient.invalidateQueries({ queryKey: ['destinations', tripId] });
          });
      }, 800);
    },
    [api, queryClient, tripId],
  );

  const change = useCallback(
    (edit: (current: readonly Stop[]) => readonly Stop[]) => {
      if (!stops) return;
      const next = edit(stops);
      if (next === stops) return;
      setHistory((h) => pushHistory(h, stops));
      setEdited(next);
      persist(next);
    },
    [persist, stops],
  );

  const undo = useCallback(() => {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory(history.slice(0, -1));
    setEdited(previous);
    persist(previous);
  }, [history, persist]);

  return {
    stops: stops ?? [],
    loading: loaded.isLoading,
    change,
    undo,
    canUndo: history.length > 0,
    save,
    stamped,
    clearStamped: () => setStamped([]),
  };
}
