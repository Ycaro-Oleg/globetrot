import { CHECKLIST_GROUPS, MILESTONES, CHECKLIST_LABEL_MAX_LENGTH } from '@globetrot/domain';
import { z } from 'zod';

/** A trip keeps at most this many checklist items, so a list stays something a person can read. */
export const CHECKLIST_MAX_ITEMS = 100;

const labelSchema = z
  .string()
  .trim()
  .min(1)
  .max(CHECKLIST_LABEL_MAX_LENGTH)
  .meta({ example: 'Passport valid for 6 months' });

export const checklistItemSchema = z.object({
  id: z.uuid(),
  group: z.enum(CHECKLIST_GROUPS),
  label: z.string(),
  done: z.boolean(),
});
export type ChecklistItemView = z.infer<typeof checklistItemSchema>;

export const addChecklistItemsFields = z.object({
  items: z
    .array(z.object({ group: z.enum(CHECKLIST_GROUPS), label: labelSchema }))
    .min(1)
    .max(30)
    .meta({ description: 'One or several items, for example a suggested starter list.' }),
});

export const updateChecklistItemFields = z
  .object({ done: z.boolean().optional(), label: labelSchema.optional() })
  .refine((value) => value.done !== undefined || value.label !== undefined, {
    error: 'Provide at least one field to change',
  });

/**
 * The stamps a change earned for the very first time (recorded now with today's date), in display order: what the
 * screens celebrate. A stamp already on record is never new again; always empty when nothing new was earned.
 */
export const stampsEarnedSchema = z.array(z.enum(MILESTONES)).meta({
  description:
    'Readiness stamps this change earned for the very first time, in display order. The screens celebrate these; ' +
    'empty when the change earned none.',
});

export const checklistSchema = z.object({
  items: z.array(checklistItemSchema),
  readiness: z.record(z.enum(MILESTONES), z.boolean()).meta({
    description:
      'The nine readiness stamps, true once earned. A stamp is never taken back: once recorded it stays true even ' +
      'when its condition no longer holds (an item unticked, a cost or a stop removed).',
  }),
  earnedOn: z.record(z.enum(MILESTONES), z.iso.date().nullable()).meta({
    description:
      'The day each stamp was first earned (YYYY-MM-DD), or null while it is not on record (not earned yet, or ' +
      'met before stamps were recorded and not changed since).',
  }),
  /**
   * Stamps this change earned for the very first time (recorded now with today's date). Only these are
   * celebrated: a stamp already on record is never new again. Always empty when only reading.
   */
  firstTime: z.array(z.enum(MILESTONES)),
  bedsMissing: z.array(z.uuid()).meta({
    description:
      'The stops (destination ids, in route order) with nights that have no bed yet: neither a `stay` cost on the ' +
      'stop nor a spot of kind `stay`. What the `stays` stamp still needs; day trips never appear.',
  }),
});
export type ChecklistView = z.infer<typeof checklistSchema>;
