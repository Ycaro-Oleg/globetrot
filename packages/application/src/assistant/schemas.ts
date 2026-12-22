import {
  CHECKLIST_GROUPS,
  EXPENSE_CATEGORIES,
  MAX_NIGHTS_PER_DESTINATION,
  PIP_CHANGES_MAX,
  PIP_DAY_MAX,
  PIP_REPORT_NOTE_MAX,
  PIP_REPORT_REASONS,
  PIP_REQUEST_MAX,
  PROPOSAL_STATUSES,
  SPOT_KINDS,
  CHECKLIST_LABEL_MAX_LENGTH,
  DAY_PLACE_MINUTES_MAX,
  DAY_PLACE_MINUTES_MIN,
  DAY_PLACE_NAME_MAX_LENGTH,
  DESTINATION_PLACE_KEY_MAX_LENGTH,
  EXPENSE_DESCRIPTION_MAX_LENGTH,
  PIP_SPOT_CANDIDATE_RADIUS_KM,
  PIP_SPOT_CANDIDATES_MAX,
  PIP_SPOT_KIND_MAX_LENGTH,
  PIP_SPOT_NAME_MAX_LENGTH,
} from '@globetrot/domain';
import { z } from 'zod';
import { stampsEarnedSchema } from '../checklists/schemas';

const reason = z.string().trim().max(240).default('');
const amount = z
  .string()
  .trim()
  .regex(/^\d{1,9}(\.\d{1,3})?$/);

/**
 * One change Pip may propose. Stops are named by the id they have on the trip. Money is in the trip's currency and
 * always an estimate. What the model answers is parsed through this; anything else is dropped.
 */
export const pipChangeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('addStop'),
    name: z.string().trim().min(1).max(120),
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .default(null),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    nights: z.number().int().min(0).max(60),
    /** Put it after this stop; null puts it at the end. */
    afterStopId: z.string().nullable().default(null),
    reason,
  }),
  z.object({ kind: z.literal('removeStop'), stopId: z.string(), reason }),
  z.object({
    kind: z.literal('setNights'),
    stopId: z.string(),
    nights: z.number().int().min(0).max(MAX_NIGHTS_PER_DESTINATION),
    reason,
  }),
  z.object({ kind: z.literal('reorder'), order: z.array(z.string()).min(2).max(100), reason }),
  z.object({
    kind: z.literal('addPlace'),
    stopId: z.string().nullable().default(null),
    name: z.string().trim().min(1).max(DAY_PLACE_NAME_MAX_LENGTH),
    minutes: z.number().int().min(DAY_PLACE_MINUTES_MIN).max(DAY_PLACE_MINUTES_MAX).default(90),
    /**
     * The trip day it goes on (1-based), when Pip plans day by day. Applying keeps it only when that day is spent
     * at the place's stop on the route as it is then; otherwise the place lands under "No day".
     */
    day: z.number().int().min(1).max(PIP_DAY_MAX).nullable().default(null),
    reason,
  }),
  /**
   * A spot for a stop's pin card: always one of the real places the person's map offered (the model only picks a
   * candidate; the server fills in the name and the place), so nothing is invented.
   */
  z.object({
    kind: z.literal('addSpot'),
    stopId: z.string(),
    name: z.string().trim().min(1).max(120),
    spotKind: z.enum(SPOT_KINDS),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    reason,
  }),
  z.object({
    kind: z.literal('addChecklistItem'),
    group: z.enum(CHECKLIST_GROUPS),
    label: z.string().trim().min(1).max(CHECKLIST_LABEL_MAX_LENGTH),
    reason,
  }),
  z.object({
    kind: z.literal('addExpense'),
    category: z.enum(EXPENSE_CATEGORIES),
    description: z.string().trim().min(1).max(EXPENSE_DESCRIPTION_MAX_LENGTH),
    amount,
    reason,
  }),
  z.object({ kind: z.literal('setMonthly'), amount, reason }),
]);
export type PipChange = z.infer<typeof pipChangeSchema>;

export const proposalSchema = z.object({
  id: z.uuid(),
  tripId: z.uuid(),
  request: z.string(),
  summary: z.string(),
  /** Money in these changes is in the trip's currency and is an estimate, never a live quote. */
  currency: z.string(),
  changes: z.array(pipChangeSchema),
  status: z.enum(PROPOSAL_STATUSES),
  applied: z.array(z.number().int()),
  /** True while "Undo" still works. */
  undoable: z.boolean(),
  createdAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
});
export type ProposalView = z.infer<typeof proposalSchema>;

/**
 * A proposal after the person decided it, with the readiness stamps applying or undoing it earned for the very
 * first time (always empty for a discard).
 */
export const proposalDecisionSchema = proposalSchema.extend({ stampsEarned: stampsEarnedSchema });

export const proposalListSchema = z.object({ proposals: z.array(proposalSchema) });

/** A real place near a stop, from the person's map, that Pip may pick as a spot. */
const spotCandidate = z.object({
  name: z.string().trim().min(1).max(PIP_SPOT_NAME_MAX_LENGTH),
  kind: z.string().trim().max(PIP_SPOT_KIND_MAX_LENGTH).default(''),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const askPipFields = z.object({
  request: z.string().trim().min(1).max(PIP_REQUEST_MAX).meta({
    description: 'What the person asks Pip, in their own words.',
    example: 'Make this trip ten days and add must-see places in Kyoto',
  }),
  spotCandidates: z
    .object({
      /** The stop, by the `placeKey` it was saved with (unique within the trip). */
      placeKey: z.string().trim().min(1).max(DESTINATION_PLACE_KEY_MAX_LENGTH),
      places: z.array(spotCandidate).min(1).max(PIP_SPOT_CANDIDATES_MAX),
    })
    .optional()
    .meta({
      description:
        `"Fill this pin": real places near one stop, from the map the person sees (at most ${PIP_SPOT_CANDIDATES_MAX}). ` +
        'Pip may then only suggest spots for that stop, chosen among these (places farther than ' +
        `${PIP_SPOT_CANDIDATE_RADIUS_KM} km from the stop are ignored).`,
    }),
});

export const applyProposalFields = z.object({
  include: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(PIP_CHANGES_MAX - 1),
    )
    .max(PIP_CHANGES_MAX)
    .meta({ description: 'Indexes of the changes to apply; the rest are left out.' }),
});

export const reportProposalFields = z.object({
  reason: z.enum(PIP_REPORT_REASONS),
  note: z
    .string()
    .trim()
    .max(PIP_REPORT_NOTE_MAX)
    .optional()
    .meta({ description: 'What is wrong with the answer, in the person’s own words.' }),
});

export const proposalReportSchema = z.object({
  proposalId: z.uuid(),
  reason: z.enum(PIP_REPORT_REASONS),
});
