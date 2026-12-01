import { z } from 'zod';
import { NotFoundError } from '../errors';
import { defineOperation } from '../operation';
import type { Ports } from '../ports';

const count = z.number().int();

/** One value per language: the account's language, or the interest-list entry's (#202). */
const byLanguage = <T extends z.ZodType>(shape: T) => z.object({ en: shape, 'pt-BR': shape });

/** The last 7 days and the 7 days before, each split by language (#202). */
const lastTwoWeeks = <T extends z.ZodType>(shape: T) =>
  z.object({ last7: byLanguage(shape), previous7: byLanguage(shape) });

const originRow = z.object({
  /** The `utm_source` or `referrer_domain` sent; `null` when none was. */
  value: z.string().nullable(),
  ...lastTwoWeeks(z.object({ leads: count, signups: count })).shape,
});

/**
 * The pre-sales counts (#202, ADR-0031). Internal and test accounts and entries never count: an address in
 * `ADMIN_EMAILS` or `METRICS_EXCLUDED_EMAILS`, a reserved test domain, or an entry sent with `internal: true`.
 * Percentages are the client's to work out from the numerator and denominator given here.
 */
export const presalesMetricsSchema = z.object({
  /**
   * Interest-list entries: confirmed in the period, made in the period and still unconfirmed, and unsubscribed in
   * the period.
   */
  leads: lastTwoWeeks(z.object({ confirmed: count, pending: count, unsubscribed: count })),
  /** Accounts made in the period, and how many of them have a confirmed email. */
  signups: lastTwoWeeks(z.object({ total: count, confirmed: count })),
  /**
   * Confirmed accounts made in the period. `measurable`: at least 7 days old; `activated`: of those, the ones that
   * created a trip within 7 days of signing up; `notYetMeasurable`: younger than 7 days.
   */
  activation: lastTwoWeeks(
    z.object({ measurable: count, activated: count, notYetMeasurable: count }),
  ),
  /** Trips created in the period (by their owner's language), and how many have a cost or a savings plan. */
  planningIntent: lastTwoWeeks(z.object({ trips: count, withPlan: count })),
  /**
   * Accounts that signed up 7 to 14 days ago (`last7`) or 14 to 21 days ago (`previous7`), and how many came back
   * between day 2 and day 7: a session started, or an audited change of theirs, on a later (UTC) day than the
   * sign-up day.
   */
  weekOneReturn: lastTwoWeeks(z.object({ cohort: count, returned: count })),
  /** Confirmed leads and sign-ups by origin: the 20 largest groups of each. */
  byOrigin: z.object({ utmSource: z.array(originRow), referrerDomain: z.array(originRow) }),
});

export const adminMetricsSchema = z.object({
  accounts: z.object({ total: count, last7: count, last30: count, verified: count }),
  trips: z.object({
    active: count,
    created30: count,
    /** Trips created in the last 30 days from the landing's plan, an example, or by hand. */
    fromPlan30: count,
    fromExample30: count,
    byHand30: count,
    /** Active trips with a monthly saving amount. */
    savingMonthly: count,
  }),
  checkinsByWeek: z.array(z.object({ week: z.string(), count })),
  sharing: z.object({ invites30: count, joins30: count, inviters30: count }),
  /** Accounts that signed up 8 to 16 weeks ago, and how many were active in weeks 1, 4 and 8. */
  retention: z.object({ cohort: count, week1: count, week4: count, week8: count }),
  money: z.object({ explorer: count, voyager: count, activePasses: count, referrals: count }),
  /** Refunds and disputes Stripe reported on one-off payments in the last 30 days (#195). */
  paymentIssues: z.object({ refunds: count, partialRefunds: count, disputes: count }),
  /** Confirmation and password-reset emails that could not be sent, in the last 7 and 30 days (#204). */
  emailFailures: z.object({
    verifyEmail: z.object({ last7: count, last30: count }),
    resetPassword: z.object({ last7: count, last30: count }),
  }),
  presales: presalesMetricsSchema,
});

/**
 * The owner's dashboard numbers (ADR-0031): counts only, for the accounts in `ADMIN_EMAILS`. Everyone else gets
 * "not found", like a page that does not exist. No count includes internal or test accounts (#202).
 */
export function createGetAdminMetrics(deps: Pick<Ports, 'admins' | 'metrics' | 'clock'>) {
  return defineOperation({
    name: 'getAdminMetrics',
    kind: 'query',
    input: z.object({}),
    output: adminMetricsSchema,
    async handler(actor) {
      if (!(await deps.admins.isAdmin(actor.userId))) throw new NotFoundError();
      return deps.metrics.snapshot(deps.clock.now());
    },
  });
}
