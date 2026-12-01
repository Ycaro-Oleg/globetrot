// The dashboard's counts against a real PostgreSQL (ADR-0031, #202): the internal-account rule in SQL agrees with
// the domain's, no count includes an internal or test account or entry, and each pre-sales count lands in the
// right week and language. Every address here is made up.
import {
  internalAddressRule,
  isInternalAddress,
  parseExcludedEmails,
  uuidV7,
} from '@globetrot/domain';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { schema } from './index';
import { createMetricsRepository, internalAddressSql } from './metrics-repository';
import { createTestDatabase, type TestDatabase } from './testing';

const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

async function database() {
  const created = await createTestDatabase();
  databases.push(created);
  return created.db;
}

const NOW = new Date('2026-11-14T12:00:00.000Z');
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
let tick = 0;
const id = () => uuidV7(Date.now() + ++tick, crypto.getRandomValues(new Uint8Array(10)));

const RULE = internalAddressRule(
  ['owner@team.dev'],
  parseExcludedEmails('qa@mail.dev, *@agency.dev')!,
);

describe('the internal-account rule in SQL', () => {
  it('agrees with the domain rule, address by address', async () => {
    const db = await database();
    const addresses = [
      'owner@team.dev',
      'other@team.dev',
      'qa@mail.dev',
      'ana@mail.dev',
      'someone@agency.dev',
      'someone@sub.agency.dev',
      'someone@example.com',
      'someone@example.org',
      'someone@example.net',
      'someone@example.com.br',
      'someone@qa.test',
      'someone@shop.example',
      'someone@nowhere.invalid',
      'someone@mail.testing',
      'odd@name@mail.dev',
    ];
    const result = await db.execute(sql`
      select value as email, ${internalAddressSql(sql`value`, RULE)} as internal
      from jsonb_array_elements_text(${JSON.stringify(addresses)}::jsonb) as value`);
    const inSql = Object.fromEntries(
      (result.rows as { email: string; internal: boolean }[]).map((row) => [
        row.email,
        row.internal,
      ]),
    );
    const inDomain = Object.fromEntries(
      addresses.map((email) => [email, isInternalAddress(email, RULE)]),
    );
    expect(inSql).toEqual(inDomain);
    expect(Object.values(inDomain).filter(Boolean)).toHaveLength(9);
  });
});

/** People who count, and the same kinds of rows for internal and test accounts that must not. */
async function seed() {
  const db = await database();
  const person = (
    userId: string,
    email: string,
    days: number,
    verified: boolean,
    locale: 'en' | 'pt-BR' | null,
  ) => ({ userId, email, days, verified, locale });
  const people = [
    person('u-ana', 'ana@mail.dev', 2, true, 'pt-BR'),
    person('u-bob', 'bob@mail.dev', 10, true, null),
    person('u-cid', 'cid@mail.dev', 12, false, 'en'),
    person('u-dan', 'dan@mail.dev', 9, true, 'pt-BR'),
    person('u-eve', 'eve@mail.dev', 16, true, 'en'),
    // Internal: an admin, an excluded address, an excluded domain, reserved test domains.
    person('u-owner', 'owner@team.dev', 2, true, 'pt-BR'),
    person('u-qa', 'qa@mail.dev', 10, true, 'en'),
    person('u-agency', 'someone@agency.dev', 3, true, 'en'),
    person('u-test', 'tester@globetrot.test', 12, true, 'en'),
    person('u-example', 'e@example.com', 5, true, 'pt-BR'),
  ];
  await db.insert(schema.user).values(
    people.map((p) => ({
      id: p.userId,
      name: p.userId,
      email: p.email,
      emailVerified: p.verified,
      createdAt: daysAgo(p.days),
    })),
  );
  await db
    .insert(schema.userPreference)
    .values(
      people.filter((p) => p.locale !== null).map((p) => ({ userId: p.userId, locale: p.locale! })),
    );
  await db.insert(schema.accountOrigin).values([
    { userId: 'u-ana', utmSource: 'x', referrerDomain: 't.co' },
    { userId: 'u-owner', utmSource: 'x', referrerDomain: 't.co' },
  ]);

  const trip = (ownerId: string, days: number) => ({
    id: id(),
    ownerId,
    title: 'Trip',
    currency: 'USD',
    createdAt: daysAgo(days),
  });
  const trips = {
    ana: trip('u-ana', 1),
    bob: trip('u-bob', 8),
    dan: trip('u-dan', 0.5),
    owner: trip('u-owner', 1),
    qa: trip('u-qa', 8),
  };
  await db.insert(schema.trip).values(Object.values(trips));
  const cost = (tripId: string) => ({
    id: id(),
    tripId,
    category: 'stay',
    status: 'paid',
    description: 'Hotel',
    amountMinor: 1000n,
    currency: 'USD',
    tripAmountMinor: 1000n,
  });
  await db.insert(schema.expense).values([cost(trips.bob.id), cost(trips.owner.id)]);
  await db.insert(schema.tripSavings).values([
    { tripId: trips.ana.id, monthlyMinor: 5000n },
    // A savings row with nothing in it is no plan.
    { tripId: trips.dan.id },
    { tripId: trips.qa.id, monthlyMinor: 5000n },
  ]);

  const session = (userId: string, days: number) => ({
    id: id(),
    token: id(),
    userId,
    expiresAt: daysAgo(-30),
    createdAt: daysAgo(days),
    updatedAt: daysAgo(days),
  });
  await db.insert(schema.session).values([
    session('u-bob', 7), // day 4 after signing up 10 days ago: came back
    session('u-cid', 12), // the sign-up day itself
    session('u-cid', 4), // day 9: too late
    session('u-eve', 15), // day 2 after signing up 16 days ago: came back
    session('u-qa', 7),
  ]);

  const audit = (
    action: string,
    actorId: string,
    days: number,
    metadata: Record<string, unknown> = {},
    actorKind = 'user',
    entityId = actorId,
  ) => ({
    id: id(),
    occurredAt: daysAgo(days),
    actorKind,
    actorId,
    action,
    entityType: 'trip',
    entityId,
    metadata,
  });
  await db.insert(schema.auditEvent).values([
    audit('trip.update', 'u-dan', 7), // day 3 after signing up 9 days ago: came back
    audit('email.failed', 'email', 10, { template: 'verifyEmail' }, 'system', 'u-cid'),
    audit('email.failed', 'email', 1, { template: 'verifyEmail' }, 'system', 'u-owner'),
    audit('trip.create', 'u-ana', 1),
    audit('trip.create', 'u-owner', 1),
    audit('interest.unsubscribe', 'visitor', 2, { locale: 'en', internal: false }, 'visitor'),
    audit('interest.unsubscribe', 'visitor', 2, { locale: 'pt-BR', internal: true }, 'visitor'),
    // Recorded before #202: no language, so it cannot be placed.
    audit('interest.unsubscribe', 'visitor', 2, {}, 'visitor'),
    audit('interest.unsubscribe', 'visitor', 8, { locale: 'pt-BR', internal: false }, 'visitor'),
  ]);

  const entry = (
    email: string,
    locale: 'en' | 'pt-BR',
    created: number,
    confirmed: number | null,
    extra: Partial<typeof schema.interestListEntry.$inferInsert> = {},
  ) => ({
    id: id(),
    email,
    locale,
    source: 'landing',
    consentAt: daysAgo(created),
    consentVersion: '2026-11-27',
    createdAt: daysAgo(created),
    confirmedAt: confirmed === null ? null : daysAgo(confirmed),
    ...extra,
  });
  await db.insert(schema.interestListEntry).values([
    entry('l1@mail.dev', 'pt-BR', 2, 1, { utmSource: 'x', referrerDomain: 't.co' }),
    entry('l2@mail.dev', 'en', 10, 9, { utmSource: 'ig' }),
    entry('l3@mail.dev', 'en', 3, null),
    // Internal: sent with `internal: true`, and addresses the rule leaves out whatever the flag says.
    entry('flagged@mail.dev', 'pt-BR', 2, 1, { internal: true, utmSource: 'x' }),
    entry('qa@mail.dev', 'en', 2, 1),
    entry('x@agency.dev', 'en', 3, null),
    entry('y@shop.example', 'pt-BR', 2, 1, { utmSource: 'x' }),
  ]);
  return db;
}

const both = <T>(en: T, ptBR: T) => ({ en, 'pt-BR': ptBR });

describe('the dashboard counts', () => {
  it('leave internal and test accounts out of the existing counts', async () => {
    const db = await seed();
    const snapshot = await createMetricsRepository(db, RULE).snapshot(NOW);
    expect(snapshot.accounts).toEqual({ total: 5, last7: 1, last30: 5, verified: 4 });
    expect(snapshot.trips).toMatchObject({ active: 3, created30: 3, byHand30: 1 });
    expect(snapshot.emailFailures.verifyEmail).toEqual({ last7: 0, last30: 1 });
    // Without the settings, the admin and the excluded addresses count; reserved test domains never do.
    const open = await createMetricsRepository(db).snapshot(NOW);
    expect(open.accounts.total).toBe(8);
  });

  it('count confirmed, pending and unsubscribed leads by week and language', async () => {
    const db = await seed();
    const { presales } = await createMetricsRepository(db, RULE).snapshot(NOW);
    expect(presales.leads).toEqual({
      last7: both(
        { confirmed: 0, pending: 1, unsubscribed: 1 },
        { confirmed: 1, pending: 0, unsubscribed: 0 },
      ),
      previous7: both(
        { confirmed: 1, pending: 0, unsubscribed: 0 },
        { confirmed: 0, pending: 0, unsubscribed: 1 },
      ),
    });
    // Without the settings the excluded address counts, but the flagged entry and test domains still do not.
    const open = await createMetricsRepository(db).snapshot(NOW);
    expect(open.presales.leads.last7.en).toEqual({ confirmed: 1, pending: 2, unsubscribed: 1 });
    expect(open.presales.leads.last7['pt-BR'].confirmed).toBe(1);
  });

  it('count sign-ups with a confirmed email, and activation only for accounts 7 days old', async () => {
    const db = await seed();
    const { presales } = await createMetricsRepository(db, RULE).snapshot(NOW);
    expect(presales.signups).toEqual({
      last7: both({ total: 0, confirmed: 0 }, { total: 1, confirmed: 1 }),
      previous7: both({ total: 2, confirmed: 1 }, { total: 1, confirmed: 1 }),
    });
    expect(presales.activation).toEqual({
      last7: both(
        { measurable: 0, activated: 0, notYetMeasurable: 0 },
        { measurable: 0, activated: 0, notYetMeasurable: 1 },
      ),
      previous7: both(
        { measurable: 1, activated: 1, notYetMeasurable: 0 },
        { measurable: 1, activated: 0, notYetMeasurable: 0 },
      ),
    });
  });

  it('count trips with a cost or a savings plan', async () => {
    const db = await seed();
    const { presales } = await createMetricsRepository(db, RULE).snapshot(NOW);
    expect(presales.planningIntent).toEqual({
      last7: both({ trips: 0, withPlan: 0 }, { trips: 2, withPlan: 1 }),
      previous7: both({ trips: 1, withPlan: 1 }, { trips: 0, withPlan: 0 }),
    });
  });

  it('count the week-1 return: a session or a change on day 2 to 7', async () => {
    const db = await seed();
    const { presales } = await createMetricsRepository(db, RULE).snapshot(NOW);
    expect(presales.weekOneReturn).toEqual({
      last7: both({ cohort: 2, returned: 1 }, { cohort: 1, returned: 1 }),
      previous7: both({ cohort: 1, returned: 1 }, { cohort: 0, returned: 0 }),
    });
  });

  it('group confirmed leads and sign-ups by origin, largest first, and return nobody', async () => {
    const db = await seed();
    const { presales } = await createMetricsRepository(db, RULE).snapshot(NOW);
    const zero = { leads: 0, signups: 0 };
    expect(presales.byOrigin.utmSource).toEqual([
      {
        value: null,
        last7: both(zero, zero),
        previous7: both({ leads: 0, signups: 2 }, { leads: 0, signups: 1 }),
      },
      {
        value: 'x',
        last7: both(zero, { leads: 1, signups: 1 }),
        previous7: both(zero, zero),
      },
      {
        value: 'ig',
        last7: both(zero, zero),
        previous7: both({ leads: 1, signups: 0 }, zero),
      },
    ]);
    expect(presales.byOrigin.referrerDomain.map((row) => row.value)).toEqual([null, 't.co']);
    expect(presales.byOrigin.referrerDomain[1]!.last7['pt-BR']).toEqual({ leads: 1, signups: 1 });
    expect(JSON.stringify(presales)).not.toMatch(/@|mail\.dev/);
  });
});
