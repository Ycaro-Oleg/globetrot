// Devices that may receive push notifications (ADR-0038). One row per device token; a token signed in to another
// account moves to it. Removed with the account. Conventions: docs/architecture/data-model.md.
import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth';

export const PUSH_PLATFORMS = ['android', 'ios'] as const;

export const pushToken = pgTable(
  'push_token',
  {
    /** The Expo push token. A device identifier: never logged, audited or exported. */
    token: text('token').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    /** The last time the app registered it: stale tokens can be dropped. */
    seenAt: timestamp('seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('push_token_user_idx').on(table.userId),
    check('push_token_platform_valid', sql`${table.platform} in ('android', 'ios')`),
    check('push_token_length', sql`char_length(${table.token}) between 10 and 255`),
  ],
);

/** Pushes already sent that must go out once (the countdown per trip and day): claimed before sending. */
export const pushNotice = pgTable(
  'push_notice',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** What it is about (a trip id). */
    ref: text('ref').notNull(),
    /** `countdown-30`, `countdown-7`, `countdown-1`. */
    kind: text('kind').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.ref, table.kind] })],
);
