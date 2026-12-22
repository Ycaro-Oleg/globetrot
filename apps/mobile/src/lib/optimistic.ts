/**
 * Changes drawn before the server answers, for what several quick taps change at once (ticks, places on a day). Under
 * them is what the server last said; the changes on their way are drawn over it. So one that is refused takes back
 * only itself, and an answer that does not know about the later taps does not undo them on the screen.
 */
import type { QueryClient, QueryKey } from '@tanstack/react-query';

interface Pending {
  /** What the server last said, and which write said it. */
  base: unknown;
  baseOf: number;
  count: number;
  changes: Map<number, (now: never) => unknown>;
  /** The base may miss something: asked again once nothing is on its way. */
  doubtful: boolean;
}

/** By cache and key, so a screen closed and opened again goes on with the same writes. */
const pending = new WeakMap<QueryClient, Map<string, Pending>>();

/**
 * Draws `change` now. The function it returns is called once with the server's whole answer, or with nothing when
 * the write did not work.
 */
export function startWrite<Data>(
  client: QueryClient,
  queryKey: QueryKey,
  change?: (now: Data) => Data,
): (answer?: Data) => void {
  const byKey = pending.get(client) ?? new Map<string, Pending>();
  pending.set(client, byKey);
  const name = JSON.stringify(queryKey);
  const state: Pending = byKey.get(name) ?? {
    base: client.getQueryData(queryKey),
    baseOf: 0,
    count: 0,
    changes: new Map(),
    doubtful: false,
  };
  byKey.set(name, state);
  const id = ++state.count;
  state.changes.set(id, change ?? ((now: Data) => now));
  const draw = () => {
    if (state.base === undefined) return;
    let now = state.base as Data;
    for (const apply of state.changes.values()) now = (apply as (data: Data) => Data)(now);
    client.setQueryData(queryKey, now);
  };
  if (change && state.base !== undefined) {
    // An answer to an older question would draw over the change.
    void client.cancelQueries({ queryKey });
    draw();
  }

  return (answer) => {
    // Signed out meanwhile: the cache was emptied, and stays so.
    const emptied = state.base !== undefined && client.getQueryData(queryKey) === undefined;
    state.changes.delete(id);
    if (answer === undefined || id < state.baseOf) state.doubtful = true;
    else {
      state.base = answer;
      state.baseOf = id;
    }
    if (!emptied) draw();
    if (state.changes.size > 0) return;
    if (byKey.get(name) === state) byKey.delete(name);
    if (state.doubtful && !emptied) void client.invalidateQueries({ queryKey });
  };
}
