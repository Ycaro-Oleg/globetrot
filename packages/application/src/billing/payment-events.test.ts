import { describe, expect, it } from 'vitest';
import { createApplication, createPaymentEvents, type UserRecord } from '../index';
import { createFakePorts } from '../testing';

const ana: UserRecord = { id: 'u-ana', email: 'ana@example.com', name: 'Ana', emailVerified: true };
const bruno: UserRecord = {
  id: 'u-bruno',
  email: 'b@example.com',
  name: 'Bruno',
  emailVerified: true,
};
const record = {
  plan: 'explorer' as const,
  interval: 'month' as const,
  status: 'active' as const,
  startedAt: new Date('2026-11-07T00:00:00.000Z'),
  currentPeriodEnd: new Date('2026-12-07T00:00:00.000Z'),
  providerCustomerId: 'cus_1',
  providerSubscriptionId: 'sub_1',
};

function setup() {
  const fake = createFakePorts({ users: [ana, bruno] });
  return { ...fake, events: createPaymentEvents(fake.ports), app: createApplication(fake.ports) };
}

describe('payment events', () => {
  it('records a subscription, then later states of it found by the provider’s id', async () => {
    const { events, state, app } = setup();
    expect(await events.apply({ kind: 'subscription', userId: ana.id, record })).toBe('applied');
    expect(state.subscriptions.get(ana.id)).toEqual(record);
    expect(
      await events.apply({
        kind: 'subscription',
        userId: null,
        record: { ...record, status: 'canceled' },
      }),
    ).toBe('applied');
    expect(state.subscriptions.get(ana.id)?.status).toBe('canceled');
    expect((await app.getBilling.execute({ kind: 'user', userId: ana.id }, {})).access).toBe(
      'explorer',
    );
    expect(state.audit.filter((e) => e.action === 'billing.subscription')).toHaveLength(2);
  });

  it('adds 200 credits once per payment', async () => {
    const { events, state } = setup();
    const topUp = { kind: 'top-up' as const, userId: ana.id, paymentId: 'pi_1' };
    expect(await events.apply(topUp)).toBe('applied');
    expect(await events.apply(topUp)).toBe('duplicate');
    expect(state.credits).toEqual([{ userId: ana.id, delta: 200, reason: 'top-up', ref: 'pi_1' }]);
  });

  it('grants a trip pass once per payment, until 30 days after the trip, only on the buyer’s own trip', async () => {
    const { events, state, app, setNow } = setup();
    setNow(new Date('2027-01-10T12:00:00.000Z'));
    const actor = { kind: 'user' as const, userId: ana.id };
    const trip = await app.createTrip.execute(actor, { title: 'Lisbon', startDate: '2027-03-01' });
    await app.replaceDestinations.execute(actor, {
      tripId: trip.id,
      destinations: [
        {
          placeKey: 'suggest:lisbon',
          name: 'Lisbon',
          countryCode: 'PT',
          latitude: 38.72,
          longitude: -9.14,
          nights: 5,
        },
      ],
    });
    const pass = { kind: 'trip-pass' as const, userId: ana.id, tripId: trip.id, paymentId: 'pi_9' };
    expect(await events.apply(pass)).toBe('applied');
    expect(await events.apply(pass)).toBe('duplicate');
    // The trip ends on 6 March: the pass lasts through 5 April.
    expect(state.passes.map((p) => p.validUntil.toISOString())).toEqual([
      '2027-04-06T00:00:00.000Z',
    ]);
    expect(await events.apply({ ...pass, userId: bruno.id, paymentId: 'pi_10' })).toBe(
      'unknown-account',
    );
    expect(state.audit.filter((e) => e.action === 'billing.trip-pass')).toHaveLength(1);
    expect((await app.getBilling.execute(actor, {})).passes.map((pass) => pass.tripId)).toEqual([
      trip.id,
    ]);
  });

  describe('refunds and disputes (#195)', () => {
    async function withPass() {
      const ctx = setup();
      const actor = { kind: 'user' as const, userId: ana.id };
      const trip = await ctx.app.createTrip.execute(actor, { title: 'Lisbon', startDate: null });
      await ctx.events.apply({
        kind: 'trip-pass',
        userId: ana.id,
        tripId: trip.id,
        paymentId: 'pi_pass',
      });
      return { ...ctx, actor, trip };
    }
    const refund = (
      patch: Partial<{ paymentId: string; full: boolean; eventId: string }> = {},
    ) => ({
      kind: 'refund' as const,
      paymentId: 'pi_pass',
      full: true,
      eventId: 'evt_1',
      ...patch,
    });

    it('a full refund revokes the trip pass and its unspent credits, once', async () => {
      const { events, state, app, actor } = await withPass();
      expect(await events.apply(refund())).toBe('applied');
      expect(await events.apply(refund())).toBe('duplicate');
      // Another event for the same refund changes nothing more either.
      expect(await events.apply(refund({ eventId: 'evt_2' }))).toBe('recorded');
      const billing = await app.getBilling.execute(actor, {});
      expect(billing.passes).toEqual([]);
      expect(state.credits).toEqual([
        { userId: ana.id, delta: 50, reason: 'grant', ref: 'trip-pass:pi_pass' },
        { userId: ana.id, delta: -50, reason: 'refund', ref: 'refund:pi_pass' },
      ]);
      expect(state.audit.filter((e) => e.action === 'billing.refund')).toEqual([
        expect.objectContaining({ metadata: { item: 'trip-pass', creditsRemoved: 50 } }),
      ]);
      expect(state.paymentIssues.map((issue) => issue.kind)).toEqual(['refund', 'refund']);
    });

    it('a repeated checkout after the refund does not grant the pass again', async () => {
      const { events, state, trip } = await withPass();
      await events.apply(refund());
      const pass = { kind: 'trip-pass' as const, userId: ana.id, tripId: trip.id };
      expect(await events.apply({ ...pass, paymentId: 'pi_pass' })).toBe('duplicate');
      expect(state.passes.filter((p) => !p.revokedAt)).toHaveLength(0);
    });

    it('removes only the credits still unspent, never below zero', async () => {
      const { events, state } = setup();
      await events.apply({ kind: 'top-up', userId: ana.id, paymentId: 'pi_top' });
      // 170 of the 200 were spent on Pip.
      state.credits.push({ userId: ana.id, delta: -170, reason: 'pip', ref: null });
      expect(await events.apply(refund({ paymentId: 'pi_top' }))).toBe('applied');
      const balance = state.credits.reduce((sum, line) => sum + line.delta, 0);
      expect(balance).toBe(0);
      expect(state.credits.at(-1)).toEqual({
        userId: ana.id,
        delta: -30,
        reason: 'refund',
        ref: 'refund:pi_top',
      });
    });

    it('a top-up whose credits were all spent is recorded, and nothing goes below zero', async () => {
      const { events, state } = setup();
      await events.apply({ kind: 'top-up', userId: ana.id, paymentId: 'pi_top' });
      state.credits.push({ userId: ana.id, delta: -200, reason: 'pip', ref: null });
      expect(await events.apply(refund({ paymentId: 'pi_top' }))).toBe('recorded');
      expect(state.credits.filter((line) => line.reason === 'refund')).toEqual([]);
    });

    it('a partial refund and a dispute change no entitlement and are recorded once', async () => {
      const { events, state, app, actor } = await withPass();
      expect(await events.apply(refund({ full: false }))).toBe('recorded');
      const dispute = { kind: 'dispute' as const, paymentId: 'pi_pass', eventId: 'evt_d' };
      expect(await events.apply(dispute)).toBe('recorded');
      expect(await events.apply(dispute)).toBe('duplicate');
      expect((await app.getBilling.execute(actor, {})).passes).toHaveLength(1);
      expect(state.credits.filter((line) => line.reason === 'refund')).toEqual([]);
      expect(state.paymentIssues).toEqual([
        { kind: 'partial-refund', paymentRef: 'pi_pass', providerEventId: 'evt_1' },
        { kind: 'dispute', paymentRef: 'pi_pass', providerEventId: 'evt_d' },
      ]);
      expect(state.audit.filter((e) => e.action === 'billing.refund')).toEqual([]);
    });

    it('a refund of a payment we granted nothing for is only recorded', async () => {
      const { events, state } = setup();
      expect(await events.apply(refund({ paymentId: 'pi_invoice' }))).toBe('recorded');
      expect(state.paymentIssues).toHaveLength(1);
      expect(state.credits).toEqual([]);
    });
  });

  it('ignores events for accounts it does not know', async () => {
    const { events, state } = setup();
    expect(await events.apply({ kind: 'subscription', userId: null, record })).toBe(
      'unknown-account',
    );
    expect(await events.apply({ kind: 'top-up', userId: 'u-gone', paymentId: 'pi_2' })).toBe(
      'unknown-account',
    );
    expect(state.credits).toHaveLength(0);
  });
});

describe('store purchases (ADR-0042)', () => {
  const storeRecord = {
    ...record,
    interval: 'year' as const,
    providerCustomerId: null,
    providerSubscriptionId: 'rc:u-ana',
    provider: 'play_store' as const,
  };

  it('records a store plan and says who charges it', async () => {
    const { events, app } = setup();
    expect(await events.apply({ kind: 'subscription', userId: ana.id, record: storeRecord })).toBe(
      'applied',
    );
    const billing = await app.getBilling.execute({ kind: 'user', userId: ana.id }, {});
    expect(billing).toMatchObject({ access: 'explorer', provider: 'play_store' });
  });

  it('never replaces a Stripe plan that still runs', async () => {
    const { events, state } = setup();
    await events.apply({ kind: 'subscription', userId: ana.id, record });
    expect(await events.apply({ kind: 'subscription', userId: ana.id, record: storeRecord })).toBe(
      'duplicate',
    );
    expect(state.subscriptions.get(ana.id)?.providerSubscriptionId).toBe('sub_1');
  });

  describe('a Stripe plan and a store plan on one account', () => {
    const buyInStore = { kind: 'subscription' as const, userId: ana.id, record: storeRecord };

    it('a late cancellation of an old Stripe plan leaves the running store plan alone', async () => {
      const { events, state } = setup();
      await events.apply({
        kind: 'subscription',
        userId: ana.id,
        record: { ...record, status: 'canceled', currentPeriodEnd: record.startedAt },
      });
      expect(await events.apply(buyInStore)).toBe('applied');
      expect(
        await events.apply({
          kind: 'subscription',
          userId: ana.id,
          record: { ...record, status: 'canceled' },
        }),
      ).toBe('duplicate');
      expect(state.subscriptions.get(ana.id)).toMatchObject({
        provider: 'play_store',
        status: 'active',
      });
    });

    it('a late cancellation in Stripe leaves a store plan that is waiting for its renewal alone', async () => {
      const { events, state, setNow } = setup();
      await events.apply(buyInStore);
      setNow(new Date(storeRecord.currentPeriodEnd.getTime() + 3_600_000));
      expect(
        await events.apply({
          kind: 'subscription',
          userId: ana.id,
          record: { ...record, status: 'canceled' },
        }),
      ).toBe('duplicate');
      expect(state.subscriptions.get(ana.id)?.provider).toBe('play_store');
    });

    it('cancels a Stripe plan whose renewal is failing before the store plan takes its place', async () => {
      const { events, state, payments } = setup();
      payments.enabled = true;
      const failing = {
        ...record,
        status: 'past_due' as const,
        currentPeriodEnd: new Date('2026-11-06T00:00:00.000Z'),
      };
      await events.apply({ kind: 'subscription', userId: ana.id, record: failing });
      expect(await events.apply(buyInStore)).toBe('applied');
      expect(payments.canceled).toEqual(['sub_1']);
      // The Stripe customer stays, so old receipts and later one-off payments still find it.
      expect(state.subscriptions.get(ana.id)).toMatchObject({
        provider: 'play_store',
        providerCustomerId: 'cus_1',
      });
    });

    it('changes nothing when Stripe does not confirm, so the event is tried again', async () => {
      const { events, state, payments } = setup();
      payments.enabled = true;
      payments.cancelFails = true;
      const failing = {
        ...record,
        status: 'past_due' as const,
        currentPeriodEnd: new Date('2026-11-06T00:00:00.000Z'),
      };
      await events.apply({ kind: 'subscription', userId: ana.id, record: failing });
      await expect(events.apply(buyInStore)).rejects.toThrow();
      expect(state.subscriptions.get(ana.id)?.providerSubscriptionId).toBe('sub_1');
    });

    it('an old store plan that ended never replaces, or cancels, a Stripe plan in its grace', async () => {
      const { events, state, payments, setNow } = setup();
      payments.enabled = true;
      setNow(new Date('2026-12-08T00:00:00.000Z'));
      await events.apply({
        kind: 'subscription',
        userId: ana.id,
        record: { ...record, status: 'past_due' },
      });
      expect(
        await events.apply({
          ...buyInStore,
          record: { ...storeRecord, status: 'canceled', currentPeriodEnd: record.startedAt },
        }),
      ).toBe('duplicate');
      expect(payments.canceled).toEqual([]);
      expect(state.subscriptions.get(ana.id)?.providerSubscriptionId).toBe('sub_1');
    });

    it('stops an old Stripe plan still retrying a payment while the store plan runs', async () => {
      const { events, state, payments } = setup();
      payments.enabled = true;
      await events.apply(buyInStore);
      expect(
        await events.apply({
          kind: 'subscription',
          userId: ana.id,
          record: { ...record, status: 'past_due' },
        }),
      ).toBe('duplicate');
      expect(payments.canceled).toEqual(['sub_1']);
      expect(state.subscriptions.get(ana.id)?.provider).toBe('play_store');
    });

    it('keeps a Stripe plan that was paid anyway, so deleting the account can still cancel it', async () => {
      const { events, ports } = setup();
      await events.apply(buyInStore);
      expect(await events.apply({ kind: 'subscription', userId: ana.id, record })).toBe('applied');
      expect(await ports.billing.findRenewingSubscription(ana.id)).toBe('sub_1');
    });

    it('ends the store plan of an account it was moved away from, and only a store plan', async () => {
      const { events, app } = setup();
      const moved = {
        kind: 'store-plan-moved' as const,
        userId: ana.id,
        providerSubscriptionId: 'rc:u-ana',
      };
      const provider = async () =>
        (await app.getBilling.execute({ kind: 'user', userId: ana.id }, {})).access;
      expect(await events.apply(moved)).toBe('duplicate');
      await events.apply(buyInStore);
      expect(await provider()).toBe('explorer');
      expect(await events.apply(moved)).toBe('applied');
      expect(await provider()).not.toBe('explorer');
      expect(await events.apply(moved)).toBe('duplicate');
      await events.apply({ kind: 'subscription', userId: ana.id, record });
      expect(await events.apply(moved)).toBe('duplicate');
      expect(await provider()).toBe('explorer');
    });
  });

  describe('refunds in the store', () => {
    const buyPass = { kind: 'pass-credit' as const, userId: ana.id, paymentId: 'rc:gpa.9' };
    const refund = { kind: 'refund' as const, paymentId: 'rc:gpa.9', full: true, eventId: 'rc:e1' };
    const actor = { kind: 'user' as const, userId: ana.id };

    it('takes back an unused pass and its credits, once, and grants nothing again', async () => {
      const { events, app, state } = setup();
      await events.apply(buyPass);
      expect(await events.apply(refund)).toBe('applied');
      expect(await events.apply(refund)).toBe('duplicate');
      expect(await events.apply({ ...refund, eventId: 'rc:e2' })).toBe('recorded');
      expect(await events.apply(buyPass)).toBe('duplicate');
      const billing = await app.getBilling.execute(actor, {});
      expect(billing.passCredits).toBe(0);
      expect(billing.credits.topUpLeft).toBe(0);
      expect(state.audit.filter((e) => e.action === 'billing.refund')).toEqual([
        expect.objectContaining({
          entityType: 'account',
          metadata: { item: 'trip-pass', creditsRemoved: 50 },
        }),
      ]);
    });

    it('takes back a pass already used on a trip', async () => {
      const { events, app } = setup();
      const trip = await app.createTrip.execute(actor, { title: 'Lisbon', startDate: null });
      await events.apply(buyPass);
      await app.redeemPassCredit.execute(actor, { tripId: trip.id });
      expect((await app.getBilling.execute(actor, {})).passes).toHaveLength(1);
      expect(await events.apply(refund)).toBe('applied');
      expect((await app.getBilling.execute(actor, {})).passes).toEqual([]);
      expect(await events.apply({ ...refund, eventId: 'rc:e2' })).toBe('recorded');
    });
  });

  it('turns a store trip pass into a pass credit with its Pip credits, once', async () => {
    const { events, app } = setup();
    expect(await events.apply({ kind: 'pass-credit', userId: ana.id, paymentId: 'rc:gpa.9' })).toBe(
      'applied',
    );
    expect(await events.apply({ kind: 'pass-credit', userId: ana.id, paymentId: 'rc:gpa.9' })).toBe(
      'duplicate',
    );
    const billing = await app.getBilling.execute({ kind: 'user', userId: ana.id }, {});
    expect(billing.passCredits).toBe(1);
    expect(billing.credits.topUpLeft).toBe(50);
  });

  it('syncs what the store says for the caller only, and is off without a store', async () => {
    const fake = createFakePorts({ users: [ana, bruno] });
    const off = createApplication(fake.ports);
    await expect(
      off.syncStorePurchases.execute({ kind: 'user', userId: ana.id }, {}),
    ).rejects.toThrow();
    const app = createApplication({
      ...fake.ports,
      store: {
        eventsFor: async (userId) => [
          { kind: 'top-up', userId, pack: 'small', paymentId: 'rc:1' },
          { kind: 'top-up', userId: bruno.id, pack: 'large', paymentId: 'rc:2' },
        ],
      },
    });
    expect(await app.syncStorePurchases.execute({ kind: 'user', userId: ana.id }, {})).toEqual({
      applied: 1,
    });
    expect(await app.syncStorePurchases.execute({ kind: 'user', userId: ana.id }, {})).toEqual({
      applied: 0,
    });
  });
});
