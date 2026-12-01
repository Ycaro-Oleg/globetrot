import { localDateIn } from '@globetrot/domain';
import type { Clock } from '../ports';
import type { Notifier } from './notifier';

/** Days before departure that get a push (ADR-0040). */
export const COUNTDOWN_DAYS = [30, 7, 1] as const;

export interface CountdownTarget {
  readonly userId: string;
  readonly tripId: string;
  readonly tripTitle: string;
  /** `YYYY-MM-DD`. */
  readonly startDate: string;
  readonly timeZone: string | null;
}

export interface CountdownStore {
  /**
   * Owners of active trips starting within the next 31 days, with trip notifications on and at least one device.
   */
  due(today: string, limit: number): Promise<CountdownTarget[]>;
  /** Records that this push went out; false when it already had. */
  claim(userId: string, ref: string, kind: string, at: Date): Promise<boolean>;
}

const DAY = 86_400_000;

/** Whole days from `today` to `date` (both `YYYY-MM-DD`). */
export function daysBetween(today: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
}

/**
 * The countdown pushes: 30, 7 and 1 day before a trip starts, counted in the person's time zone, once each per trip.
 * Run every round of the worker; a push missed on its day is not sent late.
 */
export function createCountdownNotices(deps: {
  readonly store: CountdownStore;
  readonly notifier: Notifier;
  readonly clock: Clock;
}) {
  return {
    async run(): Promise<{ sent: number }> {
      const now = deps.clock.now();
      let sent = 0;
      for (const target of await deps.store.due(localDateIn(now, null), 500)) {
        const days = daysBetween(localDateIn(now, target.timeZone), target.startDate);
        if (!(COUNTDOWN_DAYS as readonly number[]).includes(days)) continue;
        if (!(await deps.store.claim(target.userId, target.tripId, `countdown-${days}`, now)))
          continue;
        sent += await deps.notifier.notify([target.userId], {
          kind: 'countdown',
          values: { days, trip: target.tripTitle },
          path: '/(tabs)',
        });
      }
      return { sent };
    },
  };
}
