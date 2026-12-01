// Connections between pins: the lines a person draws between two stops of a trip (ADR-0041). Conventions:
// docs/architecture/data-model.md.
import { CONNECTION_LABEL_MAX_LENGTH, DRAWN_CONNECTION_KINDS, LEG_MODES } from '@globetrot/domain';
import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { trip } from './trip';

const instant = (name: string) => timestamp(name, { withTimezone: true });
const quoted = (values: readonly string[]) =>
  sql.raw(values.map((value) => `'${value}'`).join(', '));

export const pinConnection = pgTable(
  'pin_connection',
  {
    id: uuid('id').primaryKey(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trip.id, { onDelete: 'cascade' }),
    /**
     * The two stops it joins. Deliberately not foreign keys: the route is saved as a whole (its rows are replaced),
     * so the operation that changes the route removes the connections whose stop left it, in the same transaction.
     */
    fromDestinationId: uuid('from_destination_id').notNull(),
    toDestinationId: uuid('to_destination_id').notNull(),
    /** `alternate` (a plan B) or `custom` (a free link). The sequence is the route itself, never stored. */
    kind: text('kind').notNull(),
    /** How they would travel, or null. */
    mode: text('mode'),
    label: text('label'),
    /** 0-based order of the trip's connections. */
    position: integer('position').notNull(),
    createdAt: instant('created_at').defaultNow().notNull(),
    updatedAt: instant('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('pin_connection_trip_id_position_idx').on(table.tripId, table.position),
    check('pin_connection_kind_valid', sql`${table.kind} in (${quoted(DRAWN_CONNECTION_KINDS)})`),
    check(
      'pin_connection_mode_valid',
      sql`${table.mode} is null or ${table.mode} in (${quoted(LEG_MODES)})`,
    ),
    check(
      'pin_connection_label_length',
      sql`${table.label} is null or (${table.label} = btrim(${table.label}) and char_length(${table.label}) between 1 and ${sql.raw(String(CONNECTION_LABEL_MAX_LENGTH))})`,
    ),
    check('pin_connection_two_stops', sql`${table.fromDestinationId} <> ${table.toDestinationId}`),
    check('pin_connection_position_not_negative', sql`${table.position} >= 0`),
  ],
);
