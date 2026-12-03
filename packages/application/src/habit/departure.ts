import {
  DEPARTURE_STEP_KEYS,
  departurePlan,
  freeDepartureSteps,
  leavesCountry,
  localDateIn,
  toLocalDate,
  tripEntitlements,
} from '@globetrot/domain';
import { z } from 'zod';
import type { Actor } from '../actor';
import { loadRights } from '../billing/rules';
import { defineOperation } from '../operation';
import type { Ports, TripRecord } from '../ports';
import { loadTripFor } from '../trips/operations';
import { tripIdSchema } from '../trips/schemas';

export const departureStepSchema = z.enum(DEPARTURE_STEP_KEYS);
export const departureSchema = z.object({
  startDate: z.string().nullable().meta({ description: 'Null until the trip has a first day.' }),
  steps: z
    .array(
      z.object({
        key: departureStepSchema,
        dueOn: z.string().meta({ description: 'Suggested last day (YYYY-MM-DD), maybe past.' }),
        done: z.boolean(),
        due: z.boolean().meta({ description: 'The suggested day is today or past.' }),
      }),
    )
    .meta({ description: 'In date order; empty without a first day and once the trip begins.' }),
  total: z.number().int(),
  locked: z
    .number()
    .int()
    .meta({ description: 'Steps left out because the plan until departure is a paid tool.' }),
});
export type DepartureView = z.infer<typeof departureSchema>;

type ReadPorts = Pick<
  Ports,
  'trips' | 'checklist' | 'destinations' | 'preferences' | 'billing' | 'clock'
>;

async function viewOf(deps: ReadPorts, actor: Actor, trip: TripRecord): Promise<DepartureView> {
  if (!trip.startDate) return { startDate: null, steps: [], total: 0, locked: 0 };
  const now = deps.clock.now();
  const [preferences, stops, done, { rights, passed }] = await Promise.all([
    deps.preferences.find(actor.userId),
    deps.destinations.listByTrip(trip.id),
    deps.checklist.departureDone(trip.id),
    // The trip is paid for by its owner, whoever is looking.
    loadRights(deps.billing, { kind: 'user', userId: trip.ownerId }, now),
  ]);
  const all = departurePlan({
    startDate: toLocalDate(trip.startDate),
    today: localDateIn(now, preferences?.timeZone),
    abroad: leavesCountry(
      stops.map((stop) => stop.countryCode),
      preferences?.homeCountry ?? null,
      trip.currency,
    ),
    done: new Set(done),
  });
  const open = rights.access === 'trial' || tripEntitlements(rights, trip.id, passed).paid;
  const steps = open ? all : freeDepartureSteps(all);
  return {
    startDate: trip.startDate,
    steps: steps.map((step) => ({ ...step })),
    total: all.length,
    locked: all.length - steps.length,
  };
}

/** What to buy and do until departure, with dates (ADR-0044). The free plan sees the next step. */
export function createGetDeparture(deps: ReadPorts) {
  return defineOperation({
    name: 'getDeparture',
    kind: 'query',
    input: z.object({ tripId: tripIdSchema }),
    output: departureSchema,
    async handler(actor, input) {
      return viewOf(deps, actor, await loadTripFor(deps.trips, actor, input.tripId, 'view'));
    },
  });
}

/** Marks a step as done or not, for everyone on the trip. */
export function createSetDepartureStep(deps: ReadPorts & Pick<Ports, 'unitOfWork' | 'ids'>) {
  return defineOperation({
    name: 'setDepartureStep',
    kind: 'command',
    input: z.object({ tripId: tripIdSchema, step: departureStepSchema, done: z.boolean() }),
    output: departureSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      const trip = await deps.unitOfWork.run(async (tx) => {
        const found = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        await tx.checklist.setDepartureDone(found.id, input.step, input.done ? now : null);
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'departure.step',
          entityType: 'trip',
          entityId: found.id,
          metadata: { step: input.step, done: input.done },
        });
        return found;
      });
      return viewOf(deps, actor, trip);
    },
  });
}
