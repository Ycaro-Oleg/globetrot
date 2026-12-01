// Where an account's first visit came from (#202), sent with the sign-up and stored once: the same fields as an
// interest-list entry's origin. No IP address and no full URL. Exported with the account and removed with it.
// Conventions: docs/architecture/data-model.md.
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth';

export const accountOrigin = pgTable('account_origin', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  /** The referring site's host name only, in lower case. */
  referrerDomain: text('referrer_domain'),
  /** The first page's path, with no query string. */
  landingPath: text('landing_path'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
