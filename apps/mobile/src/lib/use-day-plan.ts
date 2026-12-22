/**
 * The day plan of a trip (`/v1/trips/{id}/day-places`) and its changes. Every write answers with the whole plan, so
 * the screen takes that instead of asking again; moving and removing show at once and go back if the server says no.
 */
import type { BoardPlace } from '@globetrot/client-core';
import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useDayPlaces } from './queries';
import { useSession } from './session';
import { useAction } from './use-action';

type Plan = { places: BoardPlace[]; stampsEarned?: readonly string[] };
type Answer<Data> = { data?: Data; error?: unknown };
/** A refusal that came with no body: still a refusal, not a lost connection. */
const UNSAID = { code: 'UNKNOWN' };
export type NewPlace = { name: string; destinationId: string | null; minutes: number };

export function useDayPlan(tripId: string | null) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const latest = useRef(0);
  const queryKey = ['day-places', tripId];
  const path = { id: tripId ?? '' };

  const plan = useDayPlaces(tripId);
  const current = () => queryClient.getQueryData<BoardPlace[]>(queryKey) ?? [];

  /** Runs a change and takes the plan it answers with; only the newest change's answer is drawn. */
  const write = async <Data extends Plan>(
    key: string,
    work: () => Promise<Answer<Data>>,
    options: { quiet?: boolean; optimistic?: (places: BoardPlace[]) => BoardPlace[] } = {},
  ) => {
    const id = ++latest.current;
    const before = queryClient.getQueryData<BoardPlace[]>(queryKey);
    if (options.optimistic && before) {
      void queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, options.optimistic(before));
    }
    const result = await run(key, work, { quiet: options.quiet ?? false });
    if (id === latest.current) {
      if (result.ok && result.data) queryClient.setQueryData(queryKey, result.data.places);
      else if (!result.ok) {
        if (options.optimistic && before) queryClient.setQueryData(queryKey, before);
        void queryClient.invalidateQueries({ queryKey });
      }
    } else if (!result.ok) void queryClient.invalidateQueries({ queryKey });
    // A plan for every day is a readiness stamp.
    if (result.ok) void queryClient.invalidateQueries({ queryKey: ['checklist', tripId] });
    return result;
  };

  const patch = (placeId: string, day: number | null, beforeId?: string) =>
    api.PATCH('/v1/trips/{id}/day-places/{placeId}', {
      params: { path: { ...path, placeId } },
      body: { day, ...(beforeId ? { beforeId } : {}) },
    });
  const drop = (placeId: string) =>
    api.DELETE('/v1/trips/{id}/day-places/{placeId}', { params: { path: { ...path, placeId } } });
  const post = async (place: NewPlace) => {
    const known = new Set(current().map((p) => p.id));
    const answer = await api.POST('/v1/trips/{id}/day-places', {
      params: { path },
      body: { name: place.name, destinationId: place.destinationId, minutes: place.minutes },
    });
    const created = answer.data?.places.filter((p) => !known.has(p.id) && p.name === place.name);
    return { answer, id: (created?.at(-1) ?? answer.data?.places.at(-1))?.id };
  };

  /**
   * Adds a place straight to a day. The API adds to "No day" first and then moves: if only the move fails the place
   * is kept there, and `landed` says so.
   */
  const add = (place: NewPlace, day: number | null, options: { beforeId?: string } = {}) =>
    write<Plan & { landed: number | null }>(
      'add',
      async () => {
        const { answer, id } = await post(place);
        if (!answer.data) return { error: answer.error };
        const waiting = { data: { places: answer.data.places, landed: null } };
        if (day === null || !id) return waiting;
        try {
          const moved = await patch(id, day, options.beforeId);
          return moved.data ? { data: { ...moved.data, landed: day } } : waiting;
        } catch {
          return waiting;
        }
      },
      { quiet: true },
    );

  const move = (place: BoardPlace, day: number | null, beforeId?: string) =>
    write<Plan>('move', () => patch(place.id, day, beforeId), {
      optimistic: (places) => {
        const rest = places.filter((p) => p.id !== place.id);
        const at = beforeId ? rest.findIndex((p) => p.id === beforeId) : -1;
        const moved = { ...place, day };
        return at < 0 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)];
      },
    });

  const remove = (place: BoardPlace) =>
    write<Plan>('remove', () => drop(place.id), {
      optimistic: (places) => places.filter((p) => p.id !== place.id),
    });

  /**
   * Changes a place's name or time. The API has no such call, so the changed place takes the old one's spot and the
   * old one goes; when any step fails the new one is taken away again.
   */
  const edit = (place: BoardPlace, next: Pick<NewPlace, 'name' | 'minutes'>) =>
    write<Plan>(
      'edit',
      async () => {
        const { answer, id } = await post({ destinationId: place.destinationId, ...next });
        if (!answer.data || !id) return { error: answer.error ?? UNSAID };
        const giveUp = () => drop(id).catch(() => undefined);
        try {
          const moved = await patch(id, place.day, place.id);
          const gone = moved.data ? await drop(place.id) : null;
          if (gone?.data) return { data: gone.data };
          await giveUp();
          return { error: moved.error ?? gone?.error ?? UNSAID };
        } catch (failure) {
          await giveUp();
          throw failure;
        }
      },
      { quiet: true },
    );

  /** Lays the places pinned on the map out on the days; the API only does it for an empty plan. */
  const fromMap = () =>
    write<Plan>('from-map', () =>
      api.POST('/v1/trips/{id}/day-places/from-map', { params: { path } }),
    );

  return { plan, busy, add, move, remove, edit, fromMap };
}
