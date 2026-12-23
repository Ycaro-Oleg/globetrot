// Plans and Pip credits against a real PostgreSQL: the trial from sign-up, read-only after it, a plan opening it
// again, the active-trip limit, bought credits applied once, and checkout while payments are off (ADR-0019).
import { createHmac, randomBytes } from 'node:crypto';
import { createBillingRepository, createMetricsRepository, schema } from '@globetrot/db';
import { createFakeEmail } from '@globetrot/application/testing';
import { createTestDatabase, type TestDatabase } from '@globetrot/db/testing';
import { eq, sql } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { loadApiConfig } from './config';
import { createServices } from './wire';

const STORE_SECRET = 'a-shared-secret-for-tests';
const PASSWORD = 'correct horse battery staple';
const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

let addressCounter = 0;
const nextAddress = () => `198.18.4.${++addressCounter}`;

async function harness(
  extraEnv: Record<string, string> = {},
  stripeFetch?: typeof fetch,
  revenueCatFetch?: typeof fetch,
) {
  const database = await createTestDatabase();
  databases.push(database);
  const config = loadApiConfig({
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    REQUIRE_VERIFIED_EMAIL: 'false',
    ...extraEnv,
  });
  const { app } = createServices(database.db, config, {
    email: createFakeEmail().port,
    ...(stripeFetch ? { stripeFetch } : {}),
    ...(revenueCatFetch ? { revenueCatFetch } : {}),
  });
  const origin = config.auth.baseURL;
  async function signUp(email: string) {
    const response = await app.request(`${origin}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': nextAddress() },
      body: JSON.stringify({ name: 'Ana', email, password: PASSWORD }),
    });
    expect(response.status).toBe(200);
    const json = (await response.json()) as { user: { id: string } };
    return {
      id: json.user.id,
      cookie: response.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
        .join('; '),
    };
  }
  const call = async (cookie: string, method: string, path: string, body?: unknown) => {
    const response = await app.request(`${origin}${path}`, {
      method,
      headers: {
        origin,
        cookie,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, json: (await response.json()) as Record<string, unknown> };
  };
  const webhook = (body: string, signature: string) =>
    app.request(`${origin}/v1/webhooks/stripe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'stripe-signature': signature },
      body,
    });
  const storeWebhook = (event: Record<string, unknown>) =>
    app.request(`${origin}/v1/webhooks/revenuecat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: STORE_SECRET },
      body: JSON.stringify({ api_version: '1.0', event }),
    });
  return { db: database.db, signUp, call, webhook, storeWebhook };
}

describe('billing against a real database', () => {
  it('starts a 7-day trial at sign-up, then stays free with one trip, and opens again with a plan', async () => {
    const { db, signUp, call } = await harness();
    const ana = await signUp('ana@example.com');
    const billing = await call(ana.cookie, 'GET', '/v1/me/billing');
    expect(billing.status).toBe(200);
    expect(billing.json).toMatchObject({
      access: 'trial',
      overLimit: false,
      priceCurrency: 'USD',
      trialDaysLeft: 7,
    });
    const first = await call(ana.cookie, 'POST', '/v1/trips', { title: 'Porto' });
    expect(first.status).toBe(201);
    const second = await call(ana.cookie, 'POST', '/v1/trips', { title: 'Madeira' });

    // Eight days ago: free for good, with one active trip.
    await db
      .update(schema.user)
      .set({ createdAt: sql`now() - interval '8 days'` })
      .where(eq(schema.user.id, ana.id));
    const refused = await call(ana.cookie, 'POST', '/v1/trips', { title: 'Lisbon' });
    expect(refused.status).toBe(402);
    expect(refused.json.code).toBe('PLAN_REQUIRED');
    expect((await call(ana.cookie, 'GET', '/v1/me/billing')).json).toMatchObject({
      access: 'free',
      overLimit: true,
      activeTrips: 2,
      credits: { monthly: 5 },
    });
    // Two active trips on a plan that keeps one: changes wait, archiving opens it again.
    const blocked = await call(ana.cookie, 'PATCH', `/v1/trips/${first.json.id}`, {
      title: 'Porto!',
    });
    expect(blocked.json.code).toBe('PLAN_REQUIRED');
    expect((await call(ana.cookie, 'POST', `/v1/trips/${second.json.id}/archive`)).status).toBe(
      200,
    );
    expect(
      (await call(ana.cookie, 'PATCH', `/v1/trips/${first.json.id}`, { title: 'Porto!' })).status,
    ).toBe(200);
    expect((await call(ana.cookie, 'GET', '/v1/trips')).status).toBe(200);
    const full = await call(ana.cookie, 'POST', '/v1/trips', { title: 'Lisbon' });
    expect(full.json.code).toBe('TRIP_LIMIT_REACHED');

    await createBillingRepository(db).saveSubscription(
      ana.id,
      {
        plan: 'explorer',
        interval: 'month',
        status: 'active',
        startedAt: new Date(Date.now() - 86_400_000),
        currentPeriodEnd: new Date(Date.now() + 29 * 86_400_000),
        providerCustomerId: 'cus_test',
        providerSubscriptionId: 'sub_test',
      },
      new Date(),
    );
    expect((await call(ana.cookie, 'POST', '/v1/trips', { title: 'Lisbon' })).status).toBe(201);
    expect((await call(ana.cookie, 'GET', '/v1/me/billing')).json).toMatchObject({
      access: 'explorer',
      credits: { monthly: 100 },
    });
  });

  it('applies bought credits once per payment and sums the ledger', async () => {
    const { db, signUp } = await harness();
    const ana = await signUp('ana@example.com');
    const repo = createBillingRepository(db);
    const line = {
      userId: ana.id,
      delta: 200,
      reason: 'top-up' as const,
      ref: 'pi_1',
      createdAt: new Date(),
    };
    expect(await repo.addCredits({ ...line, id: '01900000-0000-7000-8000-000000000001' })).toBe(
      true,
    );
    expect(await repo.addCredits({ ...line, id: '01900000-0000-7000-8000-000000000002' })).toBe(
      false,
    );
    await repo.addCredits({
      ...line,
      id: '01900000-0000-7000-8000-000000000003',
      delta: -1,
      reason: 'pip',
      ref: null,
    });
    expect((await repo.findAccount(ana.id))?.topUpBalance).toBe(199);
  });

  it('keeps 10 active trips in the trial', async () => {
    const { signUp, call } = await harness();
    const ana = await signUp('ana@example.com');
    for (let n = 0; n < 10; n++) {
      expect((await call(ana.cookie, 'POST', '/v1/trips', { title: `Trip ${n}` })).status).toBe(
        201,
      );
    }
    const refused = await call(ana.cookie, 'POST', '/v1/trips', { title: 'One more' });
    expect(refused.status).toBe(402);
    expect(refused.json.code).toBe('TRIP_LIMIT_REACHED');
  });

  it('says payments are not switched on yet', async () => {
    const { signUp, call } = await harness();
    const ana = await signUp('ana@example.com');
    const checkout = await call(ana.cookie, 'POST', '/v1/me/billing/checkout', {
      item: 'explorer',
    });
    expect(checkout.status).toBe(503);
  });

  it('takes Stripe’s signed webhook without a session, records the plan and checks out through Stripe', async () => {
    const stripeEnv = {
      STRIPE_SECRET_KEY: 'sk_test_integration',
      STRIPE_WEBHOOK_SECRET: 'whsec_integration',
      STRIPE_PRICE_EXPLORER_MONTHLY: 'price_em',
      STRIPE_PRICE_EXPLORER_YEARLY: 'price_ey',
      STRIPE_PRICE_VOYAGER_MONTHLY: 'price_vm',
      STRIPE_PRICE_VOYAGER_YEARLY: 'price_vy',
      STRIPE_PRICE_TOP_UP: 'price_top',
      STRIPE_PRICE_TRIP_PASS: 'price_pass',
    };
    const now = Math.floor(Date.now() / 1000);
    const stripeFetch: typeof fetch = async (input) =>
      new Response(
        JSON.stringify(
          String(input).includes('/subscriptions/')
            ? {
                id: 'sub_int',
                status: 'active',
                customer: 'cus_int',
                start_date: now,
                current_period_end: now + 30 * 86_400,
                items: { data: [{ price: { id: 'price_vm' } }] },
              }
            : { url: 'https://checkout.stripe.test/session' },
        ),
        { status: 200 },
      );
    const { db, signUp, call, webhook } = await harness(stripeEnv, stripeFetch);
    const ana = await signUp('ana@example.com');

    expect(await call(ana.cookie, 'POST', '/v1/me/billing/checkout', { item: 'voyager' })).toEqual({
      status: 200,
      json: { url: 'https://checkout.stripe.test/session' },
    });

    const body = JSON.stringify({
      type: 'checkout.session.completed',
      data: {
        object: { mode: 'subscription', subscription: 'sub_int', client_reference_id: ana.id },
      },
    });
    const signature = `t=${now},v1=${createHmac('sha256', 'whsec_integration').update(`${now}.${body}`).digest('hex')}`;
    expect((await webhook(body, 't=1,v1=bad')).status).toBe(400);
    expect((await webhook(body, signature)).status).toBe(200);
    expect((await call(ana.cookie, 'GET', '/v1/me/billing')).json).toMatchObject({
      access: 'voyager',
      maxActiveTrips: null,
    });
    expect((await call(ana.cookie, 'POST', '/v1/me/billing/portal')).status).toBe(200);

    // A trip pass, paid later by Pix: granted once, only for her own trip.
    const trip = await call(ana.cookie, 'POST', '/v1/trips', { title: 'Lisbon' });
    expect(
      (
        await call(ana.cookie, 'POST', '/v1/me/billing/checkout', {
          item: 'trip-pass',
          tripId: trip.json.id,
        })
      ).status,
    ).toBe(200);
    const bruno = await signUp('bruno@example.com');
    expect(
      (
        await call(bruno.cookie, 'POST', '/v1/me/billing/checkout', {
          item: 'trip-pass',
          tripId: trip.json.id,
        })
      ).status,
    ).toBe(404);
    const pix = JSON.stringify({
      type: 'checkout.session.async_payment_succeeded',
      data: {
        object: {
          id: 'cs_pix',
          mode: 'payment',
          payment_status: 'paid',
          payment_intent: 'pi_pix',
          client_reference_id: ana.id,
          metadata: { item: 'trip-pass', userId: ana.id, tripId: trip.json.id },
        },
      },
    });
    const pixSignature = `t=${now},v1=${createHmac('sha256', 'whsec_integration').update(`${now}.${pix}`).digest('hex')}`;
    expect((await webhook(pix, pixSignature)).status).toBe(200);
    expect((await webhook(pix, pixSignature)).status).toBe(200);
    expect((await call(ana.cookie, 'GET', '/v1/me/billing')).json.passes).toMatchObject([
      { tripId: trip.json.id },
    ]);

    // Refunded in full (#195): the pass and its 50 credits go, once; a dispute is only recorded.
    const signed = (payload: string) =>
      `t=${now},v1=${createHmac('sha256', 'whsec_integration').update(`${now}.${payload}`).digest('hex')}`;
    const refund = JSON.stringify({
      id: 'evt_refund',
      type: 'charge.refunded',
      data: { object: { id: 'ch_pix', payment_intent: 'pi_pix', amount: 4900, refunded: true } },
    });
    expect((await webhook(refund, signed(refund))).status).toBe(200);
    expect((await webhook(refund, signed(refund))).status).toBe(200);
    const dispute = JSON.stringify({
      id: 'evt_dispute',
      type: 'charge.dispute.created',
      data: { object: { id: 'dp_1', charge: 'ch_pix', payment_intent: 'pi_pix' } },
    });
    expect((await webhook(dispute, signed(dispute))).status).toBe(200);
    const after = (await call(ana.cookie, 'GET', '/v1/me/billing')).json;
    expect(after.passes).toEqual([]);
    const account = await createBillingRepository(db).findAccount(ana.id);
    expect(account?.topUpBalance).toBe(0);
    expect((await createMetricsRepository(db).snapshot(new Date())).paymentIssues).toEqual({
      refunds: 1,
      partialRefunds: 0,
      disputes: 1,
    });
    // The pass's payment still grants nothing again.
    expect((await webhook(pix, pixSignature)).status).toBe(200);
    expect((await call(ana.cookie, 'GET', '/v1/me/billing')).json.passes).toEqual([]);
  });

  it('brings in Google Play purchases, takes back a refunded pass, used or not, and follows a transfer (ADR-0042)', async () => {
    const subscribers: Record<string, unknown> = {};
    const { db, signUp, call, storeWebhook } = await harness(
      { REVENUECAT_SECRET_KEY: 'sk_test_store', REVENUECAT_WEBHOOK_AUTH: STORE_SECRET },
      undefined,
      async (input) => {
        const id = decodeURIComponent(String(input).split('/').at(-1)!);
        return new Response(JSON.stringify({ subscriber: subscribers[id] ?? {} }));
      },
    );
    const ana = await signUp('ana@example.com');
    const bruno = await signUp('bruno@example.com');
    const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    const explorer = {
      explorer: {
        store: 'play_store',
        product_plan_identifier: 'monthly',
        period_type: 'normal',
        purchase_date: at(-1),
        expires_date: at(29),
        grace_period_expires_date: null,
        unsubscribe_detected_at: null,
        billing_issues_detected_at: null,
        refunded_at: null,
        store_transaction_id: 'GPA.1',
      },
    };
    const pass = (id: string) => ({
      id,
      store: 'play_store',
      purchase_date: at(0),
      store_transaction_id: `GPA.${id}`,
    });
    subscribers[ana.id] = {
      subscriptions: explorer,
      non_subscriptions: { trip_pass: [pass('used'), pass('kept')] },
    };
    const bought = { type: 'INITIAL_PURCHASE', id: 'e1', app_user_id: ana.id };
    expect((await storeWebhook(bought)).status).toBe(200);
    expect((await storeWebhook(bought)).status).toBe(200);
    const billing = async (who: typeof ana) =>
      (await call(who.cookie, 'GET', '/v1/me/billing')).json;
    expect(await billing(ana)).toMatchObject({
      access: 'explorer',
      provider: 'play_store',
      passCredits: 2,
    });

    const trip = await call(ana.cookie, 'POST', '/v1/trips', { title: 'Lisbon' });
    await call(ana.cookie, 'POST', `/v1/trips/${String(trip.json.id)}/pass/redeem`);
    expect(await billing(ana)).toMatchObject({
      passCredits: 1,
      passes: [{ tripId: trip.json.id }],
    });

    subscribers[ana.id] = { subscriptions: explorer, non_subscriptions: {} };
    const refund = (id: string) =>
      storeWebhook({
        type: 'CANCELLATION',
        id: `refund-${id}`,
        app_user_id: ana.id,
        cancel_reason: 'CUSTOMER_SUPPORT',
        product_id: 'trip_pass',
        transaction_id: `GPA.${id}`,
      });
    for (const id of ['used', 'kept', 'kept']) expect((await refund(id)).status).toBe(200);
    expect(await billing(ana)).toMatchObject({ access: 'explorer', passCredits: 0, passes: [] });
    expect((await createBillingRepository(db).findAccount(ana.id))?.topUpBalance).toBe(0);

    subscribers[bruno.id] = subscribers[ana.id];
    subscribers[ana.id] = {};
    expect(
      (
        await storeWebhook({
          type: 'TRANSFER',
          id: 'e2',
          transferred_from: [ana.id],
          transferred_to: [bruno.id],
        })
      ).status,
    ).toBe(200);
    expect((await billing(ana)).access).toBe('trial');
    expect(await billing(bruno)).toMatchObject({ access: 'explorer', provider: 'play_store' });
  });

  it('shares a trip publicly by link, with no session, and stops it for good', async () => {
    const { signUp, call } = await harness();
    const ana = await signUp('ana@example.com');
    const trip = await call(ana.cookie, 'POST', '/v1/trips', {
      title: 'Lisbon',
      startDate: '2027-03-14',
    });
    const tripId = trip.json.id as string;
    const shared = await call(ana.cookie, 'PUT', `/v1/trips/${tripId}/share`, {});
    const slug = shared.json.slug as string;
    expect(slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const visitor = await call('', 'GET', `/v1/shared/${slug}`);
    expect(visitor.status).toBe(200);
    expect(visitor.json).toMatchObject({ title: 'Lisbon', startMonth: '2027-03', amounts: null });
    expect(JSON.stringify(visitor.json)).not.toContain('ana@example.com');
    await call(ana.cookie, 'DELETE', `/v1/trips/${tripId}/share`);
    expect((await call('', 'GET', `/v1/shared/${slug}`)).status).toBe(404);
  });

  it('cancels a renewing subscription in Stripe before deleting the account, and deletes nothing when Stripe fails (#201)', async () => {
    const stripeEnv = {
      STRIPE_SECRET_KEY: 'sk_test_integration',
      STRIPE_WEBHOOK_SECRET: 'whsec_integration',
      STRIPE_PRICE_EXPLORER_MONTHLY: 'price_em',
      STRIPE_PRICE_EXPLORER_YEARLY: 'price_ey',
      STRIPE_PRICE_VOYAGER_MONTHLY: 'price_vm',
      STRIPE_PRICE_VOYAGER_YEARLY: 'price_vy',
      STRIPE_PRICE_TOP_UP: 'price_top',
      STRIPE_PRICE_TRIP_PASS: 'price_pass',
    };
    const now = Math.floor(Date.now() / 1000);
    const stripe = { down: true, calls: [] as string[] };
    const stripeFetch: typeof fetch = async (input, init) => {
      const method = init?.method ?? 'GET';
      stripe.calls.push(`${method} ${new URL(String(input)).pathname}`);
      if (stripe.down) return new Response('{"error":{}}', { status: 500 });
      return new Response(
        JSON.stringify({
          id: 'sub_del',
          status: 'canceled',
          customer: 'cus_del',
          start_date: now,
          current_period_end: now + 30 * 86_400,
          items: { data: [{ price: { id: 'price_em' } }] },
          metadata: {},
        }),
        { status: 200 },
      );
    };
    const { db, signUp, call, webhook } = await harness(stripeEnv, stripeFetch);
    const ana = await signUp('ana-deletes@example.com');
    await db.insert(schema.subscription).values({
      userId: ana.id,
      plan: 'explorer',
      interval: 'month',
      status: 'active',
      startedAt: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      providerCustomerId: 'cus_del',
      providerSubscriptionId: 'sub_del',
    });

    // Stripe down: the deletion stops and nothing is gone.
    const refused = await call(ana.cookie, 'DELETE', '/v1/me', {
      confirmEmail: 'ana-deletes@example.com',
    });
    expect(refused.status).toBe(503);
    expect(refused.json).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(await db.select().from(schema.user).where(eq(schema.user.id, ana.id))).toHaveLength(1);
    expect(await db.select().from(schema.subscription)).toHaveLength(1);

    // Stripe back: canceled at once, then the account and its plan row are deleted.
    stripe.down = false;
    stripe.calls.length = 0;
    const deleted = await call(ana.cookie, 'DELETE', '/v1/me', {
      confirmEmail: 'ana-deletes@example.com',
    });
    expect(deleted).toEqual({ status: 200, json: { ok: true } });
    expect(stripe.calls).toEqual(['DELETE /v1/subscriptions/sub_del']);
    expect(await db.select().from(schema.user).where(eq(schema.user.id, ana.id))).toEqual([]);
    expect(await db.select().from(schema.subscription)).toEqual([]);

    // Stripe's later event about that subscription finds no account and records nothing.
    const body = JSON.stringify({
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_del', metadata: { userId: ana.id } } },
    });
    const signature = `t=${now},v1=${createHmac('sha256', 'whsec_integration').update(`${now}.${body}`).digest('hex')}`;
    expect((await webhook(body, signature)).status).toBe(200);
    expect(await db.select().from(schema.subscription)).toEqual([]);
  });

  it.each(['trialing', 'unpaid'])(
    'cancels a Stripe %s subscription, stored from the webhook, before deleting the account',
    async (stripeStatus) => {
      const stripeEnv = {
        STRIPE_SECRET_KEY: 'sk_test_integration',
        STRIPE_WEBHOOK_SECRET: 'whsec_integration',
        STRIPE_PRICE_EXPLORER_MONTHLY: 'price_em',
        STRIPE_PRICE_EXPLORER_YEARLY: 'price_ey',
        STRIPE_PRICE_VOYAGER_MONTHLY: 'price_vm',
        STRIPE_PRICE_VOYAGER_YEARLY: 'price_vy',
        STRIPE_PRICE_TOP_UP: 'price_top',
        STRIPE_PRICE_TRIP_PASS: 'price_pass',
      };
      const now = Math.floor(Date.now() / 1000);
      const calls: string[] = [];
      let userId = '';
      const stripeFetch: typeof fetch = async (input, init) => {
        const method = init?.method ?? 'GET';
        calls.push(`${method} ${new URL(String(input)).pathname}`);
        return new Response(
          JSON.stringify({
            id: 'sub_state',
            status: method === 'DELETE' ? 'canceled' : stripeStatus,
            customer: 'cus_state',
            start_date: now,
            current_period_end: now + 30 * 86_400,
            items: { data: [{ price: { id: 'price_em' } }] },
            metadata: { userId },
          }),
          { status: 200 },
        );
      };
      const { db, signUp, call, webhook } = await harness(stripeEnv, stripeFetch);
      const email = `ana-${stripeStatus}@example.com`;
      const ana = await signUp(email);
      userId = ana.id;
      const body = JSON.stringify({
        type: 'customer.subscription.updated',
        data: { object: { id: 'sub_state', metadata: { userId } } },
      });
      const signature = `t=${now},v1=${createHmac('sha256', 'whsec_integration').update(`${now}.${body}`).digest('hex')}`;
      expect((await webhook(body, signature)).status).toBe(200);
      expect(await db.select().from(schema.subscription)).toHaveLength(1);

      calls.length = 0;
      expect(await call(ana.cookie, 'DELETE', '/v1/me', { confirmEmail: email })).toEqual({
        status: 200,
        json: { ok: true },
      });
      expect(calls).toEqual(['DELETE /v1/subscriptions/sub_state']);
    },
  );

  it('deletes the account when Stripe no longer has the subscription (404), and records it', async () => {
    const stripeEnv = {
      STRIPE_SECRET_KEY: 'sk_test_integration',
      STRIPE_WEBHOOK_SECRET: 'whsec_integration',
      STRIPE_PRICE_EXPLORER_MONTHLY: 'price_em',
      STRIPE_PRICE_EXPLORER_YEARLY: 'price_ey',
      STRIPE_PRICE_VOYAGER_MONTHLY: 'price_vm',
      STRIPE_PRICE_VOYAGER_YEARLY: 'price_vy',
      STRIPE_PRICE_TOP_UP: 'price_top',
      STRIPE_PRICE_TRIP_PASS: 'price_pass',
    };
    const stripeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({ error: { type: 'invalid_request_error', code: 'resource_missing' } }),
        { status: 404 },
      );
    const { db, signUp, call } = await harness(stripeEnv, stripeFetch);
    const ana = await signUp('ana-missing@example.com');
    await db.insert(schema.subscription).values({
      userId: ana.id,
      plan: 'explorer',
      interval: 'month',
      status: 'active',
      startedAt: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      providerCustomerId: 'cus_gone',
      providerSubscriptionId: 'sub_gone',
    });
    expect(
      await call(ana.cookie, 'DELETE', '/v1/me', { confirmEmail: 'ana-missing@example.com' }),
    ).toEqual({ status: 200, json: { ok: true } });
    expect(await db.select().from(schema.user).where(eq(schema.user.id, ana.id))).toEqual([]);
    const [event] = await db
      .select()
      .from(schema.auditEvent)
      .where(eq(schema.auditEvent.action, 'account.delete'));
    expect(event?.metadata).toEqual({ uploads: 0, subscription: 'missing' });
  });

  it('deletes an account with a plan as before while payments are off', async () => {
    const { db, signUp, call } = await harness();
    const ana = await signUp('ana-off@example.com');
    await db.insert(schema.subscription).values({
      userId: ana.id,
      plan: 'explorer',
      interval: 'month',
      status: 'active',
      startedAt: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      providerCustomerId: 'cus_off',
      providerSubscriptionId: 'sub_off',
    });
    expect(
      await call(ana.cookie, 'DELETE', '/v1/me', { confirmEmail: 'ana-off@example.com' }),
    ).toEqual({ status: 200, json: { ok: true } });
    expect(await db.select().from(schema.user).where(eq(schema.user.id, ana.id))).toEqual([]);
  });
});
