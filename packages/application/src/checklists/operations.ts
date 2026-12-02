import {
  earnedStamps,
  MILESTONES,
  type ChecklistGroup,
  type MilestoneKey,
} from '@globetrot/domain';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '../errors';
import { defineOperation } from '../operation';
import type { ChecklistItemRecord, Ports, Transaction, TripRecord } from '../ports';
import { loadTripFor } from '../trips/operations';
import { tripIdSchema } from '../trips/schemas';
import {
  addChecklistItemsFields,
  CHECKLIST_MAX_ITEMS,
  checklistSchema,
  updateChecklistItemFields,
  type ChecklistView,
} from './schemas';
import { readinessOf, recordNewStamps, recordStampsBefore, type TripReadiness } from './stamps';

type ReadPorts = Pick<
  Ports,
  'trips' | 'checklist' | 'destinations' | 'expenses' | 'savings' | 'dayPlaces' | 'clock'
>;

/**
 * The lists and the stamps as the screens show them: a stamp on record stays earned for good, with the day it was
 * first earned, even when its condition no longer holds; one the trip meets now is earned too.
 */
function toChecklistView(
  readiness: TripReadiness,
  firstTime: readonly MilestoneKey[] = [],
): ChecklistView {
  return {
    items: readiness.items.map((item) => ({
      id: item.id,
      group: item.group as ChecklistGroup,
      label: item.label,
      done: item.done,
    })),
    readiness: earnedStamps(readiness.current, readiness.stamps),
    earnedOn: Object.fromEntries(
      MILESTONES.map((key) => [key, readiness.stamps[key] ?? null]),
    ) as ChecklistView['earnedOn'],
    firstTime: [...firstTime],
    bedsMissing: [...readiness.bedsMissing],
  };
}

/**
 * The lists after a change, and the stamps it earned for the very first time: those are recorded now with today's
 * date, so a stamp is never celebrated twice.
 */
async function checklistAfterChange(
  tx: Pick<Transaction, 'checklist' | 'destinations' | 'expenses' | 'savings' | 'dayPlaces'>,
  trip: TripRecord,
  now: Date,
): Promise<ChecklistView> {
  const after = await recordNewStamps(tx, trip, now);
  return toChecklistView(after, after.newlyEarned);
}

export function createGetChecklist(deps: ReadPorts) {
  return defineOperation({
    name: 'getChecklist',
    kind: 'query',
    input: z.object({ tripId: tripIdSchema }),
    output: checklistSchema,
    async handler(actor, input) {
      const trip = await loadTripFor(deps.trips, actor, input.tripId, 'view');
      // Reading never records: the changes that earn a stamp record it.
      return toChecklistView(await readinessOf(deps, trip, deps.clock.now()));
    },
  });
}

type WritePorts = Pick<Ports, 'unitOfWork' | 'clock' | 'ids'>;

export function createAddChecklistItems(deps: WritePorts) {
  return defineOperation({
    name: 'addChecklistItems',
    kind: 'command',
    input: addChecklistItemsFields.extend({ tripId: tripIdSchema }),
    output: checklistSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        if ((await tx.checklist.countByTrip(trip.id)) + input.items.length > CHECKLIST_MAX_ITEMS) {
          throw new ValidationError([
            {
              field: 'items',
              code: 'checklist_full',
              message: `A trip keeps at most ${CHECKLIST_MAX_ITEMS} checklist items`,
            },
          ]);
        }
        await recordStampsBefore(tx, trip, now);
        await tx.checklist.insertMany(
          input.items.map((item, index) => ({
            id: deps.ids.newId(),
            tripId: trip.id,
            group: item.group,
            label: item.label,
            done: false,
            // Items added together keep their order: one millisecond apart.
            createdAt: new Date(now.getTime() + index),
          })),
        );
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'checklist.add',
          entityType: 'trip',
          entityId: trip.id,
          // Labels are personal; the groups and the count are not.
          metadata: {
            groups: [...new Set(input.items.map((item) => item.group))],
            count: input.items.length,
          },
        });
        return checklistAfterChange(tx, trip, now);
      });
    },
  });
}

/** An item of another trip, or one that is missing, is the same "not found". */
async function loadOwnedItem(
  tx: Pick<Ports, 'checklist'>,
  tripId: string,
  itemId: string,
): Promise<ChecklistItemRecord> {
  const record = await tx.checklist.findById(itemId);
  if (!record || record.tripId !== tripId) throw new NotFoundError();
  return record;
}

export function createUpdateChecklistItem(deps: WritePorts) {
  return defineOperation({
    name: 'updateChecklistItem',
    kind: 'command',
    input: updateChecklistItemFields.and(z.object({ tripId: tripIdSchema, itemId: z.uuid() })),
    output: checklistSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        await loadOwnedItem(tx, trip.id, input.itemId);
        await recordStampsBefore(tx, trip, now);
        await tx.checklist.update(
          input.itemId,
          {
            ...(input.done === undefined ? {} : { done: input.done }),
            ...(input.label === undefined ? {} : { label: input.label }),
          },
          now,
        );
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'checklist.update',
          entityType: 'trip',
          entityId: trip.id,
          metadata: {
            fields: [
              input.done === undefined ? '' : 'done',
              input.label === undefined ? '' : 'label',
            ].filter(Boolean),
          },
        });
        return checklistAfterChange(tx, trip, now);
      });
    },
  });
}

export function createDeleteChecklistItem(deps: WritePorts) {
  return defineOperation({
    name: 'deleteChecklistItem',
    kind: 'command',
    input: z.object({ tripId: tripIdSchema, itemId: z.uuid() }),
    output: checklistSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        await loadOwnedItem(tx, trip.id, input.itemId);
        await recordStampsBefore(tx, trip, now);
        await tx.checklist.delete(input.itemId);
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'checklist.delete',
          entityType: 'trip',
          entityId: trip.id,
          metadata: {},
        });
        return checklistAfterChange(tx, trip, now);
      });
    },
  });
}
