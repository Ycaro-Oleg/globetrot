/** What Pip answers (`/v1/trips/{id}/pip/proposals`), and how the phone reads it. */
import type { paths } from '@globetrot/api-client';

export type Proposal =
  paths['/v1/trips/{id}/pip/proposals']['get']['responses'][200]['content']['application/json']['proposals'][number];
export type Change = Proposal['changes'][number];

/** Ideas a tap writes in the box; `today` comes from the Today screen while travelling. */
export const PIP_IDEAS = ['itinerary', 'slower', 'places', 'packing', 'costs'] as const;
export type PipIdea = (typeof PIP_IDEAS)[number] | 'today';
export const isPipIdea = (value: unknown): value is PipIdea =>
  value === 'today' || (PIP_IDEAS as readonly unknown[]).includes(value);

/** The refusals the screen explains; anything else is "that did not work". Same list as the web's. */
const KNOWN = ['RATE_LIMITED', 'SERVICE_UNAVAILABLE', 'OUT_OF_CREDITS', 'PLAN_REQUIRED'] as const;
export type PipFailure = (typeof KNOWN)[number] | 'UNKNOWN';

/** No code at all means nothing answered in time, which reads the same as Pip not being available. */
export const pipFailure = (code: string | undefined): PipFailure =>
  code === undefined ? 'SERVICE_UNAVAILABLE' : (KNOWN.find((known) => known === code) ?? 'UNKNOWN');

export interface ChangeGroup {
  day: number | null;
  entries: { change: Change; index: number }[];
}

/** A day-by-day draft reads by day: places with a day go under it, everything else comes first, as it was. */
export function groupByDay(changes: readonly Change[]): ChangeGroup[] {
  const groups = new Map<number | null, ChangeGroup>();
  changes.forEach((change, index) => {
    const day = change.kind === 'addPlace' ? change.day : null;
    const group = groups.get(day) ?? { day, entries: [] };
    group.entries.push({ change, index });
    groups.set(day, group);
  });
  return [...groups.values()].sort((a, b) => (a.day ?? 0) - (b.day ?? 0));
}
