import {
  milestones,
  recordStamps,
  stopsWithoutBed,
  toLocalDate,
  tripDays,
  type ChecklistGroup,
  type LocalDate,
  type MilestoneKey,
  type MilestoneState,
  type StampRecord,
  type TripStop,
} from '@globetrot/domain';
import { planOf } from '../budget/plan';
import type { ChecklistItemRecord, Ports, Transaction, TripRecord } from '../ports';

/** What the readiness stamps are made of: the lists, the route, the costs, the savings and the day plan. */
type StampReads = Pick<Ports, 'checklist' | 'destinations' | 'expenses' | 'savings' | 'dayPlaces'>;

export interface TripReadiness {
  /** The trip's checklist items, in the order they were added. */
  readonly items: ChecklistItemRecord[];
  /** The milestones the trip meets now, by the domain rules. */
  readonly current: MilestoneState;
  /** The stamps on record, each with the day it was first earned. */
  readonly stamps: StampRecord;
  /** The stops with nights that have no bed yet (neither a stay cost on them nor a stay spot), in route order. */
  readonly bedsMissing: string[];
}

const localDay = (now: Date): LocalDate => toLocalDate(now.toISOString().slice(0, 10));

/** The trip's lists, the milestones it meets now (derived by the same domain rules the tests cover) and its stamps. */
export async function readinessOf(
  deps: StampReads,
  trip: TripRecord,
  now: Date,
): Promise<TripReadiness> {
  const [items, destinations, expenses, savings, dayPlaces, recorded] = await Promise.all([
    deps.checklist.listByTrip(trip.id),
    deps.destinations.listByTrip(trip.id),
    deps.expenses.listByTrip(trip.id),
    deps.savings.find(trip.id),
    deps.dayPlaces.listByTrip(trip.id),
    deps.checklist.stamps(trip.id),
  ]);
  // Each scheduled place sits on the stop of its day, so "every day has a plan" reads the day plan.
  const route = destinations.map((d) => ({
    id: d.id,
    nights: d.nights,
    state: 'planned' as const,
    // A spot of kind `stay` is where the person sleeps: a bed for the `stays` stamp, like a stay cost on the stop.
    staySpot: d.spots.some((spot) => spot.kind === 'stay'),
  }));
  const days = tripDays({ startDate: null, stops: route.map((stop) => ({ ...stop, places: [] })) });
  const stops: TripStop[] = route.map((stop) => ({
    ...stop,
    places: dayPlaces
      .filter((place) => place.day !== null && days[place.day - 1]?.stopId === stop.id)
      .map((place) => ({ id: place.id, day: place.day, done: false })),
  }));
  const plan = planOf(trip, expenses, savings, {
    stops,
    checklist: items.map((item) => ({
      id: item.id,
      group: item.group as ChecklistGroup,
      done: item.done,
    })),
  });
  return {
    items,
    current: milestones(plan, localDay(now)),
    bedsMissing: stopsWithoutBed(plan).map((stop) => stop.id),
    stamps: Object.fromEntries(
      recorded.map((stamp) => [stamp.milestone, toLocalDate(stamp.earnedOn)]),
    ),
  };
}

/**
 * Records the stamps the trip has earned for the first time, with today's date, in the caller's transaction, and
 * answers its readiness with them in `newlyEarned` (display order). Every change that can earn a stamp calls it
 * after writing: the route, a cost, the savings or a check-in, moving a place onto a day, the lists, applying or
 * undoing a Pip proposal, and a trip made with stops. So a stamp is kept from the day it is first earned, whichever
 * screen earned it, and is never taken back.
 */
export async function recordNewStamps(
  tx: Pick<Transaction, 'checklist' | 'destinations' | 'expenses' | 'savings' | 'dayPlaces'>,
  trip: TripRecord,
  now: Date,
): Promise<TripReadiness & { readonly newlyEarned: MilestoneKey[] }> {
  const readiness = await readinessOf(tx, trip, now);
  const today = localDay(now);
  const { stamps, newlyEarned } = recordStamps(readiness.current, readiness.stamps, today);
  await tx.checklist.addStamps(
    trip.id,
    newlyEarned.map((milestone) => ({ milestone, earnedOn: today })),
  );
  return { ...readiness, stamps, newlyEarned };
}

/**
 * Records the stamps the trip meets before a change, with the change's day, in the same transaction. Every command
 * that records stamps calls it before writing: a milestone met but not on record yet (a trip from before every
 * change recorded its stamps) is then kept even when the change breaks its condition, and it does not count as
 * newly earned by the change, so it is not celebrated.
 */
export async function recordStampsBefore(
  tx: Pick<Transaction, 'checklist' | 'destinations' | 'expenses' | 'savings' | 'dayPlaces'>,
  trip: TripRecord,
  now: Date,
): Promise<void> {
  await recordNewStamps(tx, trip, now);
}
