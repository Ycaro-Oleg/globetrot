// The account export against a real PostgreSQL: every table that holds the person's rows is in it, including their
// place, money, check-ins, miles and paid costs on someone else's trip, and nothing that is another person's data
// or a secret is.
import { uuidV7 } from '@globetrot/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { createAccountRepository } from './account-repository';
import { schema } from './index';
import { createTestDatabase, type TestDatabase } from './testing';

const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

let tick = 0;
const id = () => uuidV7(Date.now() + ++tick, crypto.getRandomValues(new Uint8Array(10)));
const at = (day: number) => new Date(Date.UTC(2027, 0, day, 12));
const iso = (day: number) => at(day).toISOString();

/** Ana owns a trip Leo joined as a viewer; Ana joined Leo's trip as an editor. Each has secrets of their own. */
async function seed() {
  const database = await createTestDatabase();
  databases.push(database);
  const { db } = database;
  const anaTrip = id();
  const leoTrip = id();
  await db.insert(schema.user).values([
    {
      id: 'u-ana',
      name: 'Ana Ribeiro',
      email: 'ana@example.test',
      emailVerified: true,
      image: 'https://example.test/ana.png',
    },
    { id: 'u-leo', name: 'Leo Tanaka', email: 'leo@example.test', emailVerified: true },
    { id: 'u-new', name: 'New Person', email: 'new@example.test' },
  ]);
  await db.insert(schema.session).values([
    {
      id: 's-ana',
      token: 'session-token-of-ana',
      userId: 'u-ana',
      expiresAt: at(30),
      ipAddress: '203.0.113.7',
      userAgent: 'Firefox/140',
      createdAt: at(1),
      updatedAt: at(2),
    },
    {
      id: 's-leo',
      token: 'session-token-of-leo',
      userId: 'u-leo',
      expiresAt: at(30),
      ipAddress: '198.51.100.9',
      userAgent: 'Safari/18',
    },
  ]);
  await db.insert(schema.account).values({
    id: 'a-ana',
    accountId: 'u-ana',
    providerId: 'credential',
    userId: 'u-ana',
    password: 'password-hash-of-ana',
    createdAt: at(1),
  });
  await db.insert(schema.verification).values({
    id: 'v-ana',
    identifier: 'reset-password:verification-secret-of-ana',
    value: 'u-ana',
    expiresAt: at(2),
  });
  await db.insert(schema.userPreference).values({ userId: 'u-ana', homeCity: 'Recife' });
  await db.insert(schema.accountOrigin).values([
    { userId: 'u-ana', utmSource: 'x', referrerDomain: 't.co', landingPath: '/', createdAt: at(1) },
    { userId: 'u-leo', utmSource: 'leo-campaign' },
  ]);
  await db.insert(schema.pushToken).values({
    token: 'ExponentPushToken[ana-device-secret]',
    userId: 'u-ana',
    platform: 'android',
    createdAt: at(5),
    seenAt: at(6),
  });
  await db.insert(schema.trip).values([
    { id: anaTrip, ownerId: 'u-ana', title: 'Lisbon with Leo', currency: 'EUR', createdAt: at(1) },
    {
      id: leoTrip,
      ownerId: 'u-leo',
      title: 'Leo secret Tokyo plan',
      currency: 'EUR',
      createdAt: at(2),
    },
  ]);
  await db.insert(schema.tripMember).values([
    { tripId: leoTrip, userId: 'u-ana', role: 'editor', joinedAt: at(3) },
    { tripId: anaTrip, userId: 'u-leo', role: 'viewer', joinedAt: at(3) },
  ]);
  await db.insert(schema.tripInvite).values([
    {
      id: id(),
      tripId: anaTrip,
      tokenHash: 'invite-hash-of-ana',
      role: 'viewer',
      createdBy: 'u-ana',
      createdAt: at(2),
      expiresAt: at(9),
    },
    {
      id: id(),
      tripId: leoTrip,
      tokenHash: 'invite-hash-of-leo',
      role: 'editor',
      createdBy: 'u-leo',
      createdAt: at(2),
      expiresAt: at(9),
    },
  ]);
  await db.insert(schema.tripPersonMoney).values([
    { tripId: anaTrip, userId: 'u-ana', savedMinor: 1000n, monthlyMinor: 500n, updatedAt: at(4) },
    {
      tripId: leoTrip,
      userId: 'u-ana',
      shareBp: 6000,
      savedMinor: 12345n,
      monthlyMinor: 2500n,
      updatedAt: at(4),
    },
    { tripId: anaTrip, userId: 'u-leo', savedMinor: 9876543210n, updatedAt: at(4) },
  ]);
  await db.insert(schema.savingsCheckin).values([
    { tripId: leoTrip, userId: 'u-ana', week: '2027-W05', amountMinor: 2500n, createdAt: at(5) },
    { tripId: anaTrip, userId: 'u-leo', week: '2027-W05', amountMinor: 8765432109n },
  ]);
  const cost = (
    tripId: string,
    description: string,
    amountMinor: bigint,
    paidBy: string,
    day: number,
  ) => ({
    id: id(),
    tripId,
    category: 'stay',
    status: 'paid',
    description,
    amountMinor,
    currency: 'EUR',
    tripAmountMinor: amountMinor,
    paidBy,
    createdAt: at(day),
    updatedAt: at(day),
  });
  await db
    .insert(schema.expense)
    .values([
      cost(anaTrip, 'Train tickets', 4000n, 'u-ana', 6),
      cost(anaTrip, 'Hotel deposit', 30000n, 'u-leo', 7),
      cost(leoTrip, 'Ferry tickets', 5000n, 'u-ana', 8),
      cost(leoTrip, 'Leo dinner alone', 7654321098n, 'u-leo', 9),
    ]);
  await db.insert(schema.milesBalance).values([
    { userId: 'u-ana', program: 'smiles', balance: 100000, updatedAt: at(4) },
    { userId: 'u-leo', program: 'azul', balance: 555555555 },
  ]);
  await db.insert(schema.tripMiles).values([
    { tripId: leoTrip, userId: 'u-ana', program: 'smiles', miles: 60000, updatedAt: at(4) },
    { tripId: anaTrip, userId: 'u-leo', program: 'azul', miles: 444444444 },
  ]);
  await db.insert(schema.departureStep).values({ tripId: anaTrip, step: 'flights', doneAt: at(4) });
  await db.insert(schema.departureNotice).values({ tripId: anaTrip, step: 'stays', sentAt: at(4) });
  await db
    .insert(schema.tripStamp)
    .values({ tripId: anaTrip, milestone: 'dest', earnedOn: '2027-01-02' });
  // A plan B drawn between two of Ana's stops (ADR-0041).
  await db.insert(schema.pinConnection).values({
    id: id(),
    tripId: anaTrip,
    fromDestinationId: id(),
    toDestinationId: id(),
    kind: 'alternate',
    mode: 'train',
    label: 'Night train',
    position: 0,
    createdAt: at(4),
    updatedAt: at(4),
  });
  await db.insert(schema.tripShare).values([
    {
      slug: 'AnaShareSlugSecret_123',
      tripId: anaTrip,
      ownerId: 'u-ana',
      showAmounts: true,
      showPlaces: true,
      createdAt: at(5),
    },
    { slug: 'LeoShareSlugSecret_456', tripId: leoTrip, ownerId: 'u-leo' },
  ]);
  await db.insert(schema.inboundAddress).values({
    userId: 'u-ana',
    token: 'inbound-token-of-ana',
    createdAt: at(5),
  });
  await db.insert(schema.subscription).values({
    userId: 'u-ana',
    plan: 'explorer',
    interval: 'month',
    status: 'active',
    startedAt: at(1),
    currentPeriodEnd: at(31),
    providerCustomerId: 'cus_of_ana',
    providerSubscriptionId: 'sub_of_ana',
    updatedAt: at(1),
  });
  await db.insert(schema.creditLedger).values([
    {
      id: id(),
      userId: 'u-ana',
      delta: 50,
      reason: 'top-up',
      ref: 'payment-ref-of-ana',
      createdAt: at(2),
    },
    { id: id(), userId: 'u-ana', delta: -1, reason: 'pip', createdAt: at(3) },
  ]);
  await db.insert(schema.tripPass).values({
    id: id(),
    tripId: anaTrip,
    userId: 'u-ana',
    purchasedAt: at(2),
    validUntil: at(40),
    providerRef: 'pass-ref-of-ana',
  });
  await db.insert(schema.referralCode).values([
    { userId: 'u-ana', code: 'ANACODE1', createdAt: at(1) },
    { userId: 'u-leo', code: 'LEOCODE1', createdAt: at(1) },
  ]);
  await db.insert(schema.referral).values([
    { referredUserId: 'u-ana', referrerUserId: 'u-leo', createdAt: at(2), rewardedAt: at(3) },
    { referredUserId: 'u-leo', referrerUserId: 'u-ana', createdAt: at(2) },
  ]);
  await db.insert(schema.passCredit).values({
    id: id(),
    userId: 'u-ana',
    reason: 'referral',
    ref: 'referral:u-leo',
    createdAt: at(3),
    usedTripId: anaTrip,
    usedAt: at(4),
  });
  await db.insert(schema.aiUsage).values({
    id: id(),
    userId: 'u-ana',
    provider: 'deepseek',
    model: 'deepseek-chat',
    inputTokens: 1200,
    outputTokens: 300,
    createdAt: at(6),
  });
  const anaProposal = id();
  await db.insert(schema.aiProposal).values({
    id: anaProposal,
    ownerId: 'u-ana',
    tripId: leoTrip,
    request: 'Add a day in Kyoto',
    summary: 'One more day',
    changes: [{ kind: 'note' }],
    status: 'applied',
    applied: [0],
    createdAt: at(6),
    decidedAt: at(7),
  });
  await db.insert(schema.aiReport).values({
    proposalId: anaProposal,
    reason: 'wrong',
    note: 'That temple closed',
    createdAt: at(8),
  });
  await db
    .insert(schema.accountNotice)
    .values({ userId: 'u-ana', kind: 'trial-ending', sentAt: at(5) });
  await db.insert(schema.weeklyNotice).values([
    { userId: 'u-ana', week: '2027-W05', sentAt: at(5) },
    { userId: 'u-leo', week: '2027-W06', sentAt: at(12) },
  ]);
  await db.insert(schema.idempotencyKey).values({
    ownerId: 'u-ana',
    key: 'idempotency-key-of-ana',
    fingerprint: 'fingerprint',
    response: { ok: true },
  });
  await db.insert(schema.interestListEntry).values({
    id: id(),
    email: 'ana@example.test',
    locale: 'en',
    source: 'landing',
    consentAt: at(1),
    consentVersion: 'v1',
    confirmHash: 'confirm-hash-of-ana',
  });
  await db.insert(schema.auditEvent).values([
    {
      id: id(),
      occurredAt: at(2),
      actorKind: 'user',
      actorId: 'u-ana',
      action: 'trip.create',
      entityType: 'trip',
      entityId: anaTrip,
      metadata: {},
    },
    {
      id: id(),
      occurredAt: at(3),
      actorKind: 'system',
      actorId: 'email',
      action: 'email.failed',
      entityType: 'user',
      entityId: 'u-ana',
      metadata: { template: 'verifyEmail', code: 'timeout' },
    },
    {
      id: id(),
      occurredAt: at(4),
      actorKind: 'system',
      actorId: 'email',
      action: 'email.failed',
      entityType: 'user',
      entityId: 'u-leo',
      metadata: { template: 'resetPassword', code: 'leo-only-code' },
    },
    // Leo's own change to Ana's trip is Leo's history, not Ana's.
    {
      id: id(),
      occurredAt: at(4),
      actorKind: 'user',
      actorId: 'u-leo',
      action: 'trip.update',
      entityType: 'trip',
      entityId: anaTrip,
      metadata: { fields: ['leo-only-field'] },
    },
  ]);
  return { accounts: createAccountRepository(db), anaTrip, leoTrip };
}

describe('account export (PostgreSQL)', () => {
  it('holds every row that is the person’s, on their own trips and on other people’s', async () => {
    const { accounts, anaTrip, leoTrip } = await seed();
    const data = (await accounts.exportFor('u-ana'))!;

    expect(data.account).toEqual({
      name: 'Ana Ribeiro',
      email: 'ana@example.test',
      emailVerified: true,
      image: 'https://example.test/ana.png',
      createdAt: expect.any(String),
      signIn: [{ provider: 'credential', createdAt: iso(1) }],
      sessions: [
        {
          createdAt: iso(1),
          updatedAt: iso(2),
          expiresAt: iso(30),
          ipAddress: '203.0.113.7',
          userAgent: 'Firefox/140',
        },
      ],
      notificationDevices: [{ platform: 'android', createdAt: iso(5) }],
      origin: {
        utmSource: 'x',
        utmMedium: null,
        utmCampaign: null,
        referrerDomain: 't.co',
        landingPath: '/',
        createdAt: iso(1),
      },
    });
    expect(data.preferences).toMatchObject({ homeCity: 'Recife' });
    expect(data.trips).toMatchObject([
      {
        id: anaTrip,
        title: 'Lisbon with Leo',
        expenses: [
          { description: 'Train tickets', amountMinor: '4000', paidBy: 'you' },
          { description: 'Hotel deposit', amountMinor: '30000', paidBy: 'someone-else' },
        ],
        stamps: [{ milestone: 'dest', earnedOn: '2027-01-02' }],
        departureSteps: [{ step: 'flights', doneAt: iso(4) }],
        departureEmails: [{ step: 'stays', sentAt: iso(4) }],
        connections: [
          { kind: 'alternate', mode: 'train', label: 'Night train', createdAt: iso(4) },
        ],
        share: { showAmounts: true, showPlaces: true, createdAt: iso(5) },
        invites: [{ role: 'viewer', createdAt: iso(2), expiresAt: iso(9), revokedAt: null }],
      },
    ]);
    expect(data.memberships).toEqual([{ tripId: leoTrip, role: 'editor', joinedAt: iso(3) }]);
    expect(data.tripMoney).toEqual([
      {
        tripId: anaTrip,
        shareBp: null,
        savedMinor: '1000',
        monthlyMinor: '500',
        updatedAt: iso(4),
      },
      {
        tripId: leoTrip,
        shareBp: 6000,
        savedMinor: '12345',
        monthlyMinor: '2500',
        updatedAt: iso(4),
      },
    ]);
    expect(data.savingsCheckins).toEqual([
      { tripId: leoTrip, week: '2027-W05', amountMinor: '2500', createdAt: iso(5) },
    ]);
    expect(data.paidCosts).toEqual([
      {
        tripId: leoTrip,
        category: 'stay',
        status: 'paid',
        description: 'Ferry tickets',
        amountMinor: '5000',
        currency: 'EUR',
        tripAmountMinor: '5000',
        fxRate: null,
        fxSource: null,
        fxAsOf: null,
        createdAt: iso(8),
        updatedAt: iso(8),
      },
    ]);
    expect(data.miles).toEqual({
      balances: [{ program: 'smiles', balance: 100000, updatedAt: iso(4) }],
      onTrips: [{ tripId: leoTrip, program: 'smiles', miles: 60000, updatedAt: iso(4) }],
    });
    expect(data.pipProposals).toEqual([
      {
        tripId: leoTrip,
        request: 'Add a day in Kyoto',
        summary: 'One more day',
        changes: [{ kind: 'note' }],
        status: 'applied',
        applied: [0],
        createdAt: iso(6),
        decidedAt: iso(7),
      },
    ]);
    expect(data.pipReports).toEqual([
      {
        tripId: leoTrip,
        request: 'Add a day in Kyoto',
        reason: 'wrong',
        note: 'That temple closed',
        createdAt: iso(8),
      },
    ]);
    expect(data.pipUsage).toEqual([
      {
        provider: 'deepseek',
        model: 'deepseek-chat',
        inputTokens: 1200,
        outputTokens: 300,
        createdAt: iso(6),
      },
    ]);
    expect(data.inboundAddress).toEqual({ createdAt: iso(5) });
    expect(data.billing).toEqual({
      subscription: {
        plan: 'explorer',
        interval: 'month',
        status: 'active',
        startedAt: iso(1),
        currentPeriodEnd: iso(31),
        updatedAt: iso(1),
      },
      pipCredits: [
        { delta: 50, reason: 'top-up', createdAt: iso(2) },
        { delta: -1, reason: 'pip', createdAt: iso(3) },
      ],
      tripPasses: [{ tripId: anaTrip, purchasedAt: iso(2), validUntil: iso(40), revokedAt: null }],
      passCredits: [{ reason: 'referral', createdAt: iso(3), usedTripId: anaTrip, usedAt: iso(4) }],
    });
    expect(data.referrals).toEqual({
      code: 'ANACODE1',
      codeCreatedAt: iso(1),
      claimedAt: iso(2),
      friendsJoined: 1,
    });
    expect(data.notices).toEqual({
      account: [{ kind: 'trial-ending', sentAt: iso(5) }],
      weekly: [{ week: '2027-W05', sentAt: iso(5) }],
    });
    expect(data.interestList).toMatchObject({ source: 'landing', consentVersion: 'v1' });
    expect(data.history).toEqual([
      {
        occurredAt: iso(3),
        actorKind: 'system',
        action: 'email.failed',
        entityType: 'user',
        entityId: 'u-ana',
        metadata: { template: 'verifyEmail', code: 'timeout' },
      },
      {
        occurredAt: iso(2),
        actorKind: 'user',
        action: 'trip.create',
        entityType: 'trip',
        entityId: anaTrip,
        metadata: {},
      },
    ]);
  });

  it('holds no secret and nothing of another person', async () => {
    const { accounts } = await seed();
    const text = JSON.stringify(await accounts.exportFor('u-ana'));
    for (const value of [
      'session-token-of-ana',
      'password-hash-of-ana',
      'verification-secret-of-ana',
      'ana-device-secret',
      'invite-hash-of-ana',
      'AnaShareSlugSecret_123',
      'inbound-token-of-ana',
      'cus_of_ana',
      'sub_of_ana',
      'payment-ref-of-ana',
      'pass-ref-of-ana',
      'idempotency-key-of-ana',
      'confirm-hash-of-ana',
      // Leo: his id (as a payer, a referrer, in a reference), his account, his trip and his rows on Ana's trip.
      'u-leo',
      'leo@example.test',
      'Leo Tanaka',
      'Leo secret Tokyo plan',
      '198.51.100.9',
      'session-token-of-leo',
      'leo-campaign',
      'invite-hash-of-leo',
      'LeoShareSlugSecret_456',
      '9876543210',
      '8765432109',
      '7654321098',
      'Leo dinner alone',
      '555555555',
      '444444444',
      'LEOCODE1',
      'leo-only-code',
      'leo-only-field',
    ]) {
      expect(text, value).not.toContain(value);
    }
  });

  it('gives the other side the same: Leo’s place and paid cost on Ana’s trip, nothing of Ana', async () => {
    const { accounts, anaTrip, leoTrip } = await seed();
    const data = (await accounts.exportFor('u-leo'))!;
    expect(data.memberships).toEqual([{ tripId: anaTrip, role: 'viewer', joinedAt: iso(3) }]);
    expect(data.trips).toMatchObject([
      {
        id: leoTrip,
        expenses: [
          { description: 'Ferry tickets', paidBy: 'someone-else' },
          { description: 'Leo dinner alone', paidBy: 'you' },
        ],
        share: { showAmounts: false, showPlaces: false },
        invites: [{ role: 'editor' }],
      },
    ]);
    expect(data.paidCosts).toMatchObject([{ tripId: anaTrip, description: 'Hotel deposit' }]);
    expect(data.referrals).toEqual({
      code: 'LEOCODE1',
      codeCreatedAt: iso(1),
      claimedAt: iso(2),
      friendsJoined: 1,
    });
    const text = JSON.stringify(data);
    for (const value of [
      'u-ana',
      'ana@example.test',
      'Ana Ribeiro',
      'Lisbon with Leo',
      'Train tickets',
      '203.0.113.7',
      'Recife',
      'ANACODE1',
      'session-token-of-leo',
      'invite-hash-of-leo',
      'LeoShareSlugSecret_456',
    ]) {
      expect(text, value).not.toContain(value);
    }
  });

  it('exports an account that holds nothing yet as empty sections, and nobody as null', async () => {
    const { accounts } = await seed();
    expect(await accounts.exportFor('u-nobody')).toBeNull();
    expect(await accounts.exportFor('u-new')).toMatchObject({
      account: {
        email: 'new@example.test',
        image: null,
        sessions: [],
        notificationDevices: [],
        origin: null,
      },
      trips: [],
      memberships: [],
      tripMoney: [],
      savingsCheckins: [],
      paidCosts: [],
      miles: { balances: [], onTrips: [] },
      pipReports: [],
      pipUsage: [],
      inboundAddress: null,
      billing: { subscription: null, pipCredits: [], tripPasses: [], passCredits: [] },
      referrals: { code: null, codeCreatedAt: null, claimedAt: null, friendsJoined: 0 },
      notices: { account: [], weekly: [] },
      interestList: null,
      history: [],
    });
  });
});
