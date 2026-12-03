// A trip's checklists: items in four groups, each done or not. Conventions: docs/architecture/data-model.md.
import { CHECKLIST_GROUPS, DEPARTURE_STEP_KEYS, MILESTONES } from '@globetrot/domain';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { trip } from './trip';

const instant = (name: string) => timestamp(name, { withTimezone: true });
const groups = sql.raw(CHECKLIST_GROUPS.map((group) => `'${group}'`).join(', '));
const milestones = sql.raw(MILESTONES.map((key) => `'${key}'`).join(', '));

export const checklistItem = pgTable(
  'checklist_item',
  {
    id: uuid('id').primaryKey(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trip.id, { onDelete: 'cascade' }),
    /** `documents`, `money`, `bookings` or `packing`. */
    group: text('group').notNull(),
    label: text('label').notNull(),
    done: boolean('done')
      .notNull()
      .default(sql`false`),
    createdAt: instant('created_at').defaultNow().notNull(),
    updatedAt: instant('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('checklist_item_trip_id_created_at_idx').on(table.tripId, table.createdAt),
    check('checklist_item_group_valid', sql`${table.group} in (${groups})`),
    check(
      'checklist_item_label_length',
      sql`${table.label} = btrim(${table.label}) and char_length(${table.label}) between 1 and 120`,
    ),
  ],
);

/**
 * The readiness stamps a trip has earned, each with the day it was first earned. A stamp is recorded once and never
 * changes, even if it comes off later, so the celebration is shown only the first time.
 */
export const tripStamp = pgTable(
  'trip_stamp',
  {
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trip.id, { onDelete: 'cascade' }),
    /** One of the nine readiness milestones. */
    milestone: text('milestone').notNull(),
    earnedOn: date('earned_on', { mode: 'string' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.milestone] }),
    check('trip_stamp_milestone_valid', sql`${table.milestone} in (${milestones})`),
  ],
);

/** The steps until departure the people of a trip marked as done (ADR-0044); no row means not done. */
export const departureStep = pgTable(
  'departure_step',
  {
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trip.id, { onDelete: 'cascade' }),
    step: text('step').notNull(),
    doneAt: instant('done_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.step] }),
    check(
      'departure_step_valid',
      sql`${table.step} in (${sql.raw(DEPARTURE_STEP_KEYS.map((key) => `'${key}'`).join(', '))})`,
    ),
  ],
);

/** Steps already reminded by email (ADR-0044), so the worker never writes twice about the same one. */
export const departureNotice = pgTable(
  'departure_notice',
  {
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trip.id, { onDelete: 'cascade' }),
    step: text('step').notNull(),
    sentAt: instant('sent_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.step] }),
    check(
      'departure_notice_step_valid',
      sql`${table.step} in (${sql.raw(DEPARTURE_STEP_KEYS.map((key) => `'${key}'`).join(', '))})`,
    ),
  ],
);
