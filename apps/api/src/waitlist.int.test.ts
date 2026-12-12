// Waitlist mode (ADR-0045) against a real PostgreSQL: no new accounts by e-mail, the same answer for a known and an
// unknown address, existing accounts still sign in, checkout closed even with Stripe set, the interest list open.
import { randomBytes } from 'node:crypto';
import { createFakeEmail } from '@globetrot/application/testing';
import { schema } from '@globetrot/db';
import { createTestDatabase, type TestDatabase } from '@globetrot/db/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { loadApiConfig } from './config';
import { createServices } from './wire';

const PASSWORD = 'correct horse battery staple';
const STRIPE = {
  STRIPE_SECRET_KEY: 'sk_test_integration',
  STRIPE_WEBHOOK_SECRET: 'whsec_integration',
  STRIPE_PRICE_EXPLORER_MONTHLY: 'price_em',
  STRIPE_PRICE_EXPLORER_YEARLY: 'price_ey',
  STRIPE_PRICE_VOYAGER_MONTHLY: 'price_vm',
  STRIPE_PRICE_VOYAGER_YEARLY: 'price_vy',
  STRIPE_PRICE_TOP_UP: 'price_top',
  STRIPE_PRICE_TRIP_PASS: 'price_pass',
};
const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

let addressCounter = 0;
const nextAddress = () => `198.18.9.${++addressCounter}`;

/** One database, served once with sign-up open and once in waitlist mode, both with Stripe configured. */
async function harness() {
  const database = await createTestDatabase();
  databases.push(database);
  const secret = randomBytes(32).toString('hex');
  const stripeFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ url: 'https://checkout.stripe.test/session' }), { status: 200 });
  const serve = (extra: Record<string, string>) => {
    const config = loadApiConfig({
      NODE_ENV: 'test',
      DATABASE_URL: database.url,
      BETTER_AUTH_SECRET: secret,
      REQUIRE_VERIFIED_EMAIL: 'false',
      ...STRIPE,
      ...extra,
    });
    const { app } = createServices(database.db, config, {
      email: createFakeEmail().port,
      stripeFetch,
    });
    const origin = config.auth.baseURL;
    return (path: string, body?: unknown, cookie?: string) =>
      app.request(`${origin}${path}`, {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          'x-forwarded-for': nextAddress(),
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body ?? {}),
      });
  };
  return { database, open: serve({}), waitlist: serve({ FEATURE_WAITLIST: 'true' }) };
}

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');

describe('waitlist mode', () => {
  it('refuses every e-mail sign-up alike and makes no account', async () => {
    const { database, open, waitlist } = await harness();
    expect(
      (
        await open('/api/auth/sign-up/email', {
          name: 'Ana',
          email: 'ana@example.com',
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);

    for (const email of ['ana@example.com', 'bia@example.com']) {
      const response = await waitlist('/api/auth/sign-up/email', {
        name: 'Someone',
        email,
        password: PASSWORD,
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'SIGN_UP_CLOSED' });
    }
    expect(await database.db.select().from(schema.user)).toHaveLength(1);
  });

  it('keeps existing accounts signing in, closes checkout, and opens the interest list', async () => {
    const { open, waitlist } = await harness();
    await open('/api/auth/sign-up/email', {
      name: 'Ana',
      email: 'ana@example.com',
      password: PASSWORD,
    });

    const signIn = await waitlist('/api/auth/sign-in/email', {
      email: 'ana@example.com',
      password: PASSWORD,
    });
    expect(signIn.status).toBe(200);
    const cookie = cookieOf(signIn);

    expect((await open('/v1/me/billing/checkout', { item: 'explorer' }, cookie)).status).toBe(200);
    expect((await waitlist('/v1/me/billing/checkout', { item: 'explorer' }, cookie)).status).toBe(
      503,
    );

    // Without FEATURE_INTEREST_LIST: waitlist mode opens the list on its own.
    const lead = await waitlist('/v1/leads', {
      email: 'carla@example.com',
      locale: 'pt-BR',
      source: 'landing',
      consent: true,
    });
    expect(lead.status).toBe(202);
    expect(
      (
        await open('/v1/leads', {
          email: 'dani@example.com',
          locale: 'en',
          source: 'landing',
          consent: true,
        })
      ).status,
    ).toBe(404);
  });
});
