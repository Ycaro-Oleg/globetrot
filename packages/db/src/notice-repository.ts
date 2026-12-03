import { and, asc, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import type { Database } from './client';
import {
  accountNotice,
  departureNotice,
  departureStep,
  destination,
  savingsCheckin,
  subscription,
  trip,
  tripPass,
  tripPersonMoney,
  tripSavings,
  user,
  userPreference,
  weeklyNotice,
} from './schema';

/** The worker's queries for one-time account emails (packages/application/src/billing/trial-reminders.ts). */

type Executor = Pick<Database, 'select' | 'insert' | 'delete'>;
export type NoticeKind = 'trial-ending' | 'trial-ended';

export function createNoticeRepository(executor: Executor) {
  return {
    /**
     * Verified accounts that signed up in `(after, upTo]`, with no plan paid past `now` and no `kind` email yet.
     * Only what the email needs: the address, the first name, the language, the sign-up time and the title of
     * the trip changed most recently (not archived), so the email can name it.
     */
    async due(kind: NoticeKind, range: { after: Date; upTo: Date }, now: Date, limit: number) {
      return executor
        .select({
          userId: user.id,
          email: user.email,
          name: user.name,
          locale: sql<string>`coalesce(${userPreference.locale}, 'en')`,
          currency: sql<string>`coalesce(${userPreference.currency}, 'USD')`,
          signedUpAt: user.createdAt,
          tripTitle: sql<
            string | null
          >`(select ${trip.title} from ${trip} where ${trip.ownerId} = ${user.id} and ${trip.status} <> 'archived' order by ${trip.updatedAt} desc limit 1)`,
        })
        .from(user)
        .leftJoin(userPreference, eq(userPreference.userId, user.id))
        .where(
          and(
            eq(user.emailVerified, true),
            gt(user.createdAt, range.after),
            lte(user.createdAt, range.upTo),
            sql`not exists (select 1 from ${subscription} where ${subscription.userId} = ${user.id} and ${subscription.currentPeriodEnd} > ${now})`,
            sql`not exists (select 1 from ${accountNotice} where ${accountNotice.userId} = ${user.id} and ${accountNotice.kind} = ${kind})`,
          ),
        )
        .limit(limit);
    },
    /** Marks the email as sent before sending; false when another round already did. */
    async claim(userId: string, kind: NoticeKind, at: Date): Promise<boolean> {
      const rows = await executor
        .insert(accountNotice)
        .values({ userId, kind, sentAt: at })
        .onConflictDoNothing()
        .returning({ userId: accountNotice.userId });
      return rows.length > 0;
    },
    /** Gives the claim back when sending failed, so a later round tries again. */
    async release(userId: string, kind: NoticeKind): Promise<void> {
      await executor
        .delete(accountNotice)
        .where(and(eq(accountNotice.userId, userId), eq(accountNotice.kind, kind)));
    },
  };
}

export type NoticeRepository = ReturnType<typeof createNoticeRepository>;

/** The worker's queries for the weekly saving reminder (packages/application/src/habit/weekly-reminders.ts). */
export function createWeeklyNoticeRepository(executor: Executor) {
  return {
    /**
     * Verified accounts with the reminder on, saving monthly for an active trip they own (or their own part of one
     * they plan with others), with no check-in and no reminder in `week`. Only what the email needs.
     */
    async due(week: string, limit: number) {
      const saving = sql`(
        exists (select 1 from ${trip} join ${tripSavings} on ${tripSavings.tripId} = ${trip.id}
          where ${trip.ownerId} = ${user.id} and ${trip.status} <> 'archived' and ${tripSavings.monthlyMinor} > 0)
        or exists (select 1 from ${tripPersonMoney} join ${trip} on ${trip.id} = ${tripPersonMoney.tripId}
          where ${tripPersonMoney.userId} = ${user.id} and ${trip.status} <> 'archived' and ${tripPersonMoney.monthlyMinor} > 0)
      )`;
      return executor
        .select({
          userId: user.id,
          email: user.email,
          name: user.name,
          locale: sql<string>`coalesce(${userPreference.locale}, 'en')`,
          timeZone: userPreference.timeZone,
          tripTitle: sql<
            string | null
          >`(select ${trip.title} from ${trip} where ${trip.ownerId} = ${user.id} and ${trip.status} <> 'archived' order by ${trip.updatedAt} desc limit 1)`,
        })
        .from(user)
        .leftJoin(userPreference, eq(userPreference.userId, user.id))
        .where(
          and(
            eq(user.emailVerified, true),
            sql`coalesce(${userPreference.weeklyReminder}, true)`,
            saving,
            sql`not exists (select 1 from ${savingsCheckin} where ${savingsCheckin.userId} = ${user.id} and ${savingsCheckin.week} = ${week})`,
            sql`not exists (select 1 from ${weeklyNotice} where ${weeklyNotice.userId} = ${user.id} and ${weeklyNotice.week} = ${week})`,
          ),
        )
        .limit(limit);
    },
    async claim(userId: string, week: string, at: Date): Promise<boolean> {
      const rows = await executor
        .insert(weeklyNotice)
        .values({ userId, week, sentAt: at })
        .onConflictDoNothing()
        .returning({ userId: weeklyNotice.userId });
      return rows.length > 0;
    },
    async release(userId: string, week: string): Promise<void> {
      await executor
        .delete(weeklyNotice)
        .where(and(eq(weeklyNotice.userId, userId), eq(weeklyNotice.week, week)));
    },
  };
}

/** The worker's queries for the steps until departure (packages/application/src/habit/departure-reminders.ts). */
export function createDepartureNoticeRepository(executor: Executor) {
  return {
    /**
     * Trips with a first day ahead and a pass in force, whose owner is verified and gets these emails, after the trip
     * `after` in id order. Which steps are due is the domain's rule, so every such trip is read, page by page.
     */
    async page(after: string | null, now: Date, limit: number) {
      const list = (query: ReturnType<typeof sql>) =>
        sql<string[]>`coalesce((${query}), '[]'::json)`;
      return executor
        .select({
          tripId: trip.id,
          tripTitle: trip.title,
          tripCurrency: trip.currency,
          startDate: sql<string>`${trip.startDate}`,
          userId: user.id,
          email: user.email,
          name: user.name,
          locale: sql<string>`coalesce(${userPreference.locale}, 'en')`,
          timeZone: userPreference.timeZone,
          homeCountry: userPreference.homeCountry,
          countryCodes: sql<
            (string | null)[]
          >`coalesce((select json_agg(${destination.countryCode}) from ${destination} where ${destination.tripId} = ${trip.id}), '[]'::json)`,
          done: list(
            sql`select json_agg(${departureStep.step}) from ${departureStep} where ${departureStep.tripId} = ${trip.id}`,
          ),
          sent: list(
            sql`select json_agg(${departureNotice.step}) from ${departureNotice} where ${departureNotice.tripId} = ${trip.id}`,
          ),
        })
        .from(trip)
        .innerJoin(user, eq(user.id, trip.ownerId))
        .leftJoin(userPreference, eq(userPreference.userId, user.id))
        .where(
          and(
            after === null ? undefined : gt(trip.id, after),
            eq(user.emailVerified, true),
            sql`coalesce(${userPreference.departureReminder}, true)`,
            sql`${trip.status} <> 'archived'`,
            // A day of room for time zones: the domain decides with the person's own date.
            sql`${trip.startDate} >= (${now.toISOString()}::timestamptz at time zone 'UTC')::date`,
            sql`exists (select 1 from ${tripPass} where ${tripPass.tripId} = ${trip.id} and ${tripPass.revokedAt} is null and ${tripPass.validUntil} > ${now})`,
          ),
        )
        .orderBy(asc(trip.id))
        .limit(limit);
    },
    /** Marks the steps as written about before sending; only the ones no other round had. */
    async claim(tripId: string, steps: readonly string[], at: Date): Promise<string[]> {
      const rows = await executor
        .insert(departureNotice)
        .values(steps.map((step) => ({ tripId, step, sentAt: at })))
        .onConflictDoNothing()
        .returning({ step: departureNotice.step });
      return rows.map((row) => row.step);
    },
    async release(tripId: string, steps: readonly string[]): Promise<void> {
      await executor
        .delete(departureNotice)
        .where(and(eq(departureNotice.tripId, tripId), inArray(departureNotice.step, [...steps])));
    },
  };
}
