/**
 * The trip's lists and readiness stamps (`/v1/trips/{id}/checklist`). A tick, a new item and a removal show at once;
 * every write answers with the whole lists, and what the server refuses goes back with a message.
 */
import type { paths } from '@globetrot/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useSession } from './session';
import { useAction } from './use-action';

export type Checklist =
  paths['/v1/trips/{id}/checklist']['get']['responses'][200]['content']['application/json'];
export type ChecklistItem = Checklist['items'][number];
export type NewItem = Pick<ChecklistItem, 'group' | 'label'>;

/** An item on its way to the server has no id yet: it shows, but cannot be ticked. */
export const isWaiting = (item: ChecklistItem) => item.id.startsWith('waiting-');

export function useChecklist(tripId: string | null, onStamps: (earned: readonly string[]) => void) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const latest = useRef(0);
  const queryKey = ['checklist', tripId];
  const path = { id: tripId ?? '' };

  const lists = useQuery({
    queryKey,
    enabled: !!tripId,
    queryFn: async (): Promise<Checklist> => {
      const { data, error } = await api.GET('/v1/trips/{id}/checklist', { params: { path } });
      if (error || !data) throw new Error('checklist');
      return data;
    },
  });

  const write = async (
    key: string,
    work: () => Promise<{ data?: Checklist; error?: unknown }>,
    optimistic?: (items: ChecklistItem[]) => ChecklistItem[],
  ) => {
    const id = ++latest.current;
    const before = queryClient.getQueryData<Checklist>(queryKey);
    if (optimistic && before) {
      void queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, { ...before, items: optimistic(before.items) });
    }
    const result = await run(key, work);
    if (result.ok && result.data) {
      // Only the newest change's answer is drawn: an older one does not know about the taps after it.
      if (id === latest.current) queryClient.setQueryData(queryKey, result.data);
      if (result.data.firstTime.length > 0) onStamps(result.data.firstTime);
      void queryClient.invalidateQueries({ queryKey: ['habit', tripId] });
    } else {
      if (id === latest.current && before) queryClient.setQueryData(queryKey, before);
      void queryClient.invalidateQueries({ queryKey });
    }
    return result;
  };

  const patch = (itemId: string, done: boolean) =>
    api.PATCH('/v1/trips/{id}/checklist/{itemId}', {
      params: { path: { ...path, itemId } },
      body: { done },
    });
  const post = (items: NewItem[]) =>
    api.POST('/v1/trips/{id}/checklist', { params: { path }, body: { items } });

  const tick = (item: ChecklistItem) =>
    write(
      'tick',
      () => patch(item.id, !item.done),
      (items) => items.map((i) => (i.id === item.id ? { ...i, done: !item.done } : i)),
    );

  const add = (items: NewItem[]) =>
    write(
      'add',
      () => post(items),
      (now) => [
        ...now,
        ...items.map((item, i) => ({ ...item, id: `waiting-${Date.now()}-${i}`, done: false })),
      ],
    );

  const remove = (item: ChecklistItem) =>
    write(
      'remove',
      () =>
        api.DELETE('/v1/trips/{id}/checklist/{itemId}', {
          params: { path: { ...path, itemId: item.id } },
        }),
      (items) => items.filter((i) => i.id !== item.id),
    );

  /** Undo of a removal: the item again, ticked if it was. */
  const putBack = (item: ChecklistItem) =>
    write('add', async () => {
      const known = new Set(
        queryClient.getQueryData<Checklist>(queryKey)?.items.map((i) => i.id) ?? [],
      );
      const added = await post([{ group: item.group, label: item.label }]);
      const back = added.data?.items.find((i) => !known.has(i.id) && i.label === item.label);
      return item.done && back ? patch(back.id, true) : added;
    });

  return { lists, busy, tick, add, remove, putBack };
}
