import {
  NO_INTERNAL_ADDRESSES,
  RESERVED_TEST_DOMAINS,
  RESERVED_TEST_TOP_LEVEL,
  type InternalAddressRule,
} from '@globetrot/domain';
import { sql, type SQL } from 'drizzle-orm';
import type { Database } from './client';

/**
 * The internal metrics (ADR-0031): counts only, straight from the database, for the owner's dashboard. Nothing
 * here returns a person, an email or a trip's content. Internal and test accounts and interest-list entries
 * never count (#202): the rule runs inside each query, so no address ever leaves the database.
 */
type Executor = Pick<Database, 'execute'>;

const num = (value: unknown) => Number(value ?? 0);
const DAY = 86_400_000;

/** A JSON list as a set SQL can test with `in`: an empty list matches nothing (and is still valid SQL). */
const setOf = (values: readonly string[]) =>
  sql`(select jsonb_array_elements_text(${JSON.stringify(values)}::jsonb))`;

/**
 * The SQL twin of `isInternalAddress` (packages/domain): true for a stored, lower-case address that is one of
 * the rule's addresses or domains, or on a reserved test domain. `metrics-repository.int.test.ts` checks that
 * both agree.
 */
export function internalAddressSql(email: SQL, rule: InternalAddressRule): SQL {
  const domain = sql`substring(${email} from '@([^@]*)$')`;
  const topLevel = `(^|\\.)(${RESERVED_TEST_TOP_LEVEL.join('|')})$`;
  return sql`coalesce(
    ${email} in ${setOf(rule.addresses)}
    or ${domain} in ${setOf(rule.domains)}
    or ${domain} in ${setOf(RESERVED_TEST_DOMAINS)}
    or ${domain} ~ ${topLevel},
    false)`;
}

const LOCALES = ['en', 'pt-BR'] as const;
type Locale = (typeof LOCALES)[number];
const WEEKS = ['last7', 'previous7'] as const;
type Week = (typeof WEEKS)[number];
type Counts<K extends string> = Record<K, number>;
type TwoWeeks<K extends string> = Record<Week, Record<Locale, Counts<K>>>;

/** Every field at zero, for both weeks and both languages. */
function twoWeeks<K extends string>(fields: readonly K[]): TwoWeeks<K> {
  const zero = () => Object.fromEntries(fields.map((field) => [field, 0])) as Counts<K>;
  return {
    last7: { en: zero(), 'pt-BR': zero() },
    previous7: { en: zero(), 'pt-BR': zero() },
  };
}

const isWeek = (value: unknown): value is Week => WEEKS.includes(value as Week);
const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);

/** Adds grouped rows (`period`, `locale` and one column per field) into a two-week shape. */
function fill<K extends string>(
  target: TwoWeeks<K>,
  rows: readonly Record<string, unknown>[],
  columns: Record<K, string>,
): TwoWeeks<K> {
  for (const row of rows) {
    if (!isWeek(row.period) || !isLocale(row.locale)) continue;
    const counts = target[row.period][row.locale];
    for (const field of Object.keys(columns) as K[]) {
      counts[field] += num(row[columns[field]]);
    }
  }
  return target;
}

/** How many groups of each origin the dashboard gets: the largest ones. */
const ORIGIN_GROUPS = 20;

export function createMetricsRepository(
  executor: Executor,
  rule: InternalAddressRule = NO_INTERNAL_ADDRESSES,
) {
  const one = async (query: SQL) => {
    const result = await executor.execute(query);
    return (result.rows[0] ?? {}) as Record<string, unknown>;
  };
  const all = async (query: SQL) =>
    (await executor.execute(query)).rows as Record<string, unknown>[];
  const internal = (email: SQL) => internalAddressSql(email, rule);
  /** The ids of internal accounts, for the counts that start from a trip, a payment or an audit event. */
  const internalUsers = sql`(select id from "user" where ${internal(sql`email`)})`;
  /** The account's language: its preference, else the default (`en`), as everywhere else. */
  const accountLocale = sql`coalesce(p.locale, 'en')`;

  /** The pre-sales counts (#202): the last 7 days and the 7 days before, by language. */
  async function presales(now: Date) {
    const since7 = new Date(now.getTime() - 7 * DAY);
    const since14 = new Date(now.getTime() - 14 * DAY);
    const since21 = new Date(now.getTime() - 21 * DAY);
    const period = (instant: SQL) =>
      sql`case when ${instant} > ${since7} then 'last7' else 'previous7' end`;
    const inTwoWeeks = (instant: SQL) => sql`${instant} > ${since14} and ${instant} <= ${now}`;
    const countedEntry = sql`not e.internal and not ${internal(sql`e.email`)}`;
    const countedAccount = sql`not ${internal(sql`u.email`)}`;

    // Interest-list entries (ADR-0037): confirmed, still pending, and unsubscribed. An unsubscribed entry is gone,
    // so its language and whether it was internal come from its audit event (recorded since #202; older events
    // carry neither and are left out).
    const leads = await all(sql`
      select 'confirmed' as kind, ${period(sql`e.confirmed_at`)} as period, e.locale, count(*) as n
      from interest_list_entry e
      where ${inTwoWeeks(sql`e.confirmed_at`)} and ${countedEntry}
      group by 2, 3
      union all
      select 'pending', ${period(sql`e.created_at`)}, e.locale, count(*)
      from interest_list_entry e
      where e.confirmed_at is null and ${inTwoWeeks(sql`e.created_at`)} and ${countedEntry}
      group by 2, 3
      union all
      select 'unsubscribed', ${period(sql`a.occurred_at`)}, a.metadata->>'locale', count(*)
      from audit_event a
      where a.action = 'interest.unsubscribe' and ${inTwoWeeks(sql`a.occurred_at`)}
        and a.metadata ? 'locale' and coalesce(a.metadata->>'internal', 'false') <> 'true'
      group by 2, 3`);
    const leadCounts = twoWeeks(['confirmed', 'pending', 'unsubscribed'] as const);
    fill(
      leadCounts,
      leads.map((row) => ({ ...row, [String(row.kind)]: row.n })),
      { confirmed: 'confirmed', pending: 'pending', unsubscribed: 'unsubscribed' },
    );

    // Accounts made in the two weeks: sign-ups with a confirmed email, and activation (a trip within 7 days of
    // signing up, by the trip's row or its audited creation). Only accounts at least 7 days old are measurable.
    const accounts = await all(sql`
      select ${period(sql`u.created_at`)} as period, ${accountLocale} as locale,
        count(*) as total,
        count(*) filter (where u.email_verified) as confirmed,
        count(*) filter (where u.email_verified and u.created_at <= ${since7}) as measurable,
        count(*) filter (
          where u.email_verified and u.created_at <= ${since7} and (
            exists (
              select 1 from trip t
              where t.owner_id = u.id and t.created_at < u.created_at + interval '7 days'
            )
            or exists (
              select 1 from audit_event a
              where a.actor_id = u.id and a.action = 'trip.create'
                and a.occurred_at < u.created_at + interval '7 days'
            )
          )
        ) as activated,
        count(*) filter (where u.email_verified and u.created_at > ${since7}) as not_yet
      from "user" u left join user_preference p on p.user_id = u.id
      where ${inTwoWeeks(sql`u.created_at`)} and ${countedAccount}
      group by 1, 2`);

    // Trips made in the two weeks, and how many have a cost or a savings plan (an amount set aside or a monthly
    // amount, the trip's or anyone's on a trip planned together).
    const trips = await all(sql`
      select ${period(sql`t.created_at`)} as period, ${accountLocale} as locale,
        count(*) as trips,
        count(*) filter (
          where exists (select 1 from expense x where x.trip_id = t.id)
            or exists (
              select 1 from trip_savings s
              where s.trip_id = t.id and (s.monthly_minor > 0 or s.saved_minor > 0)
            )
            or exists (
              select 1 from trip_person_money m
              where m.trip_id = t.id and (m.monthly_minor > 0 or m.saved_minor > 0)
            )
        ) as with_plan
      from trip t
        join "user" u on u.id = t.owner_id
        left join user_preference p on p.user_id = t.owner_id
      where ${inTwoWeeks(sql`t.created_at`)} and ${countedAccount}
      group by 1, 2`);

    // Week-1 return: accounts that signed up 7 to 14 days ago (14 to 21 for the week before) and came back on day
    // 2 to 7, day 1 being the (UTC) day of sign-up: a session started, or a change of theirs in the audit log.
    const signUpDayPlus = (days: number) =>
      sql`(((u.created_at at time zone 'UTC')::date + ${days}::int)::timestamp at time zone 'UTC')`;
    const returns = await all(sql`
      select case when u.created_at > ${since14} then 'last7' else 'previous7' end as period,
        ${accountLocale} as locale,
        count(*) as cohort,
        count(*) filter (
          where exists (
            select 1 from session s
            where s.user_id = u.id
              and s.created_at >= ${signUpDayPlus(1)} and s.created_at < ${signUpDayPlus(7)}
          )
          or exists (
            select 1 from audit_event a
            where a.actor_id = u.id and a.actor_kind = 'user'
              and a.occurred_at >= ${signUpDayPlus(1)} and a.occurred_at < ${signUpDayPlus(7)}
          )
        ) as returned
      from "user" u left join user_preference p on p.user_id = u.id
      where u.created_at > ${since21} and u.created_at <= ${since7} and ${countedAccount}
      group by 1, 2`);

    // Confirmed leads and sign-ups by origin. `null` is "none sent".
    const origins = await all(sql`
      with people as (
        select 'lead' as kind, e.utm_source, e.referrer_domain, e.locale,
          ${period(sql`e.confirmed_at`)} as period
        from interest_list_entry e
        where ${inTwoWeeks(sql`e.confirmed_at`)} and ${countedEntry}
        union all
        select 'signup', o.utm_source, o.referrer_domain, ${accountLocale},
          ${period(sql`u.created_at`)}
        from "user" u
          left join account_origin o on o.user_id = u.id
          left join user_preference p on p.user_id = u.id
        where ${inTwoWeeks(sql`u.created_at`)} and ${countedAccount}
      )
      select 'utmSource' as dimension, utm_source as value, period, locale,
        count(*) filter (where kind = 'lead') as leads,
        count(*) filter (where kind = 'signup') as signups
      from people group by 2, 3, 4
      union all
      select 'referrerDomain', referrer_domain, period, locale,
        count(*) filter (where kind = 'lead'),
        count(*) filter (where kind = 'signup')
      from people group by 2, 3, 4`);
    const byOrigin = (dimension: 'utmSource' | 'referrerDomain') => {
      const groups = new Map<string | null, TwoWeeks<'leads' | 'signups'>>();
      for (const row of origins.filter((each) => each.dimension === dimension)) {
        const value = (row.value as string | null) ?? null;
        const group = groups.get(value) ?? twoWeeks(['leads', 'signups'] as const);
        groups.set(value, fill(group, [row], { leads: 'leads', signups: 'signups' }));
      }
      const size = (group: TwoWeeks<'leads' | 'signups'>) =>
        WEEKS.flatMap((week) => LOCALES.map((locale) => group[week][locale])).reduce(
          (sum, counts) => sum + counts.leads + counts.signups,
          0,
        );
      return [...groups.entries()]
        .sort(
          ([a, first], [b, second]) =>
            size(second) - size(first) || String(a).localeCompare(String(b)),
        )
        .slice(0, ORIGIN_GROUPS)
        .map(([value, group]) => ({ value, ...group }));
    };

    return {
      leads: leadCounts,
      signups: fill(twoWeeks(['total', 'confirmed'] as const), accounts, {
        total: 'total',
        confirmed: 'confirmed',
      }),
      activation: fill(
        twoWeeks(['measurable', 'activated', 'notYetMeasurable'] as const),
        accounts,
        { measurable: 'measurable', activated: 'activated', notYetMeasurable: 'not_yet' },
      ),
      planningIntent: fill(twoWeeks(['trips', 'withPlan'] as const), trips, {
        trips: 'trips',
        withPlan: 'with_plan',
      }),
      weekOneReturn: fill(twoWeeks(['cohort', 'returned'] as const), returns, {
        cohort: 'cohort',
        returned: 'returned',
      }),
      byOrigin: { utmSource: byOrigin('utmSource'), referrerDomain: byOrigin('referrerDomain') },
    };
  }

  return {
    async snapshot(now: Date) {
      const since30 = new Date(now.getTime() - 30 * DAY);
      const since7 = new Date(now.getTime() - 7 * DAY);
      const accounts = await one(sql`
        select count(*) as total,
          count(*) filter (where created_at > ${since7}) as last7,
          count(*) filter (where created_at > ${since30}) as last30,
          count(*) filter (where email_verified) as verified
        from "user" where not ${internal(sql`email`)}`);
      const trips = await one(sql`
        select count(*) filter (where status <> 'archived') as active,
          count(*) filter (where created_at > ${since30}) as created30
        from trip where owner_id not in ${internalUsers}`);
      const sources = await one(sql`
        select
          count(*) filter (where metadata ? 'fromSuggestion') as from_plan,
          count(*) filter (where metadata ? 'fromExample') as from_example,
          count(*) filter (where not (metadata ? 'fromSuggestion') and not (metadata ? 'fromExample')) as by_hand
        from audit_event
        where action = 'trip.create' and occurred_at > ${since30} and actor_id not in ${internalUsers}`);
      const goals = await one(sql`
        select count(*) as saving from trip_savings s join trip t on t.id = s.trip_id
        where t.status <> 'archived' and s.monthly_minor > 0 and t.owner_id not in ${internalUsers}`);
      const checkins = await executor.execute(sql`
        select week, count(*) as n from savings_checkin where user_id not in ${internalUsers}
        group by week order by week desc limit 8`);
      const sharing = await one(sql`
        select
          count(*) filter (where action = 'trip.invite.create') as invites,
          count(*) filter (where action = 'trip.member.join') as joins,
          count(distinct actor_id) filter (where action = 'trip.invite.create') as inviters
        from audit_event where occurred_at > ${since30} and actor_id not in ${internalUsers}`);
      const retention = await one(sql`
        with cohort as (
          select id, created_at from "user"
          where created_at <= ${new Date(now.getTime() - 56 * DAY)}
            and created_at > ${new Date(now.getTime() - 112 * DAY)}
            and not ${internal(sql`email`)}
        ),
        active as (
          select c.id,
            bool_or(a.occurred_at between c.created_at + interval '7 days' and c.created_at + interval '14 days') as w1,
            bool_or(a.occurred_at between c.created_at + interval '28 days' and c.created_at + interval '35 days') as w4,
            bool_or(a.occurred_at between c.created_at + interval '56 days' and c.created_at + interval '63 days') as w8
          from cohort c left join audit_event a on a.actor_id = c.id
          group by c.id
        )
        select count(*) as cohort,
          count(*) filter (where w1) as w1, count(*) filter (where w4) as w4, count(*) filter (where w8) as w8
        from active`);
      const money = await one(sql`
        select
          (select count(*) from subscription where status = 'active' and plan = 'explorer' and current_period_end > ${now} and user_id not in ${internalUsers}) as explorer,
          (select count(*) from subscription where status = 'active' and plan = 'voyager' and current_period_end > ${now} and user_id not in ${internalUsers}) as voyager,
          (select count(*) from trip_pass where valid_until > ${now} and revoked_at is null and user_id not in ${internalUsers}) as passes,
          (select count(*) from referral where referred_user_id not in ${internalUsers}) as referrals`);
      // Refunds and disputes Stripe reported (#195): kinds only. A payment issue names no account, so the
      // internal-account rule (#202) cannot apply to it.
      const issues = await one(sql`
        select
          count(*) filter (where kind = 'refund') as refunds,
          count(*) filter (where kind = 'partial-refund') as partial_refunds,
          count(*) filter (where kind = 'dispute') as disputes
        from payment_issue where created_at > ${since30}`);
      // Failed confirmation and reset emails (#204), counted from their audit events: type and code only.
      const failures = await one(sql`
        select
          count(*) filter (where metadata->>'template' = 'verifyEmail' and occurred_at > ${since7}) as verify7,
          count(*) filter (where metadata->>'template' = 'verifyEmail') as verify30,
          count(*) filter (where metadata->>'template' = 'resetPassword' and occurred_at > ${since7}) as reset7,
          count(*) filter (where metadata->>'template' = 'resetPassword') as reset30
        from audit_event
        where action = 'email.failed' and occurred_at > ${since30} and entity_id not in ${internalUsers}`);
      return {
        accounts: {
          total: num(accounts.total),
          last7: num(accounts.last7),
          last30: num(accounts.last30),
          verified: num(accounts.verified),
        },
        trips: {
          active: num(trips.active),
          created30: num(trips.created30),
          fromPlan30: num(sources.from_plan),
          fromExample30: num(sources.from_example),
          byHand30: num(sources.by_hand),
          savingMonthly: num(goals.saving),
        },
        checkinsByWeek: (checkins.rows as { week: string; n: unknown }[]).map((row) => ({
          week: row.week,
          count: num(row.n),
        })),
        sharing: {
          invites30: num(sharing.invites),
          joins30: num(sharing.joins),
          inviters30: num(sharing.inviters),
        },
        retention: {
          cohort: num(retention.cohort),
          week1: num(retention.w1),
          week4: num(retention.w4),
          week8: num(retention.w8),
        },
        money: {
          explorer: num(money.explorer),
          voyager: num(money.voyager),
          activePasses: num(money.passes),
          referrals: num(money.referrals),
        },
        paymentIssues: {
          refunds: num(issues.refunds),
          partialRefunds: num(issues.partial_refunds),
          disputes: num(issues.disputes),
        },
        emailFailures: {
          verifyEmail: { last7: num(failures.verify7), last30: num(failures.verify30) },
          resetPassword: { last7: num(failures.reset7), last30: num(failures.reset30) },
        },
        presales: await presales(now),
      };
    },
  };
}

export type MetricsRepository = ReturnType<typeof createMetricsRepository>;
