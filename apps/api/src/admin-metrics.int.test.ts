// The dashboard's endpoint against a real PostgreSQL (ADR-0031, #202): only a verified admin sees it, and the
// internal-account rule from ADMIN_EMAILS and METRICS_EXCLUDED_EMAILS reaches the counts. Made-up addresses only.
import { randomBytes } from 'node:crypto';
import { createFakeEmail } from '@globetrot/application/testing';
import { schema } from '@globetrot/db';
import { createTestDatabase, type TestDatabase } from '@globetrot/db/testing';
import { createMemoryStorage } from '@globetrot/storage';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { loadApiConfig } from './config';
import { createServices } from './wire';

const PASSWORD = 'correct horse battery staple';
const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

let counter = 0;

describe('GET /v1/admin/metrics (PostgreSQL)', () => {
  it('answers a verified admin, leaves internal accounts out, and is "not found" for others', async () => {
    const database = await createTestDatabase();
    databases.push(database);
    const config = loadApiConfig({
      NODE_ENV: 'test',
      DATABASE_URL: database.url,
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      REQUIRE_VERIFIED_EMAIL: 'false',
      ADMIN_EMAILS: 'owner@team.dev',
      METRICS_EXCLUDED_EMAILS: 'qa@mail.dev,*@agency.dev',
    });
    const { app } = createServices(database.db, config, {
      email: createFakeEmail().port,
      storage: createMemoryStorage(),
    });
    const origin = config.auth.baseURL;
    const signUp = async (email: string, extra: Record<string, unknown> = {}) => {
      const response = await app.request(`${origin}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          'x-forwarded-for': `198.18.9.${++counter}`,
        },
        body: JSON.stringify({ name: 'Someone', email, password: PASSWORD, ...extra }),
      });
      expect(response.status).toBe(200);
      return response.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
        .join('; ');
    };
    const metrics = (cookie: string) =>
      app.request(`${origin}/v1/admin/metrics`, { headers: { cookie } });

    const owner = await signUp('owner@team.dev', { origin: { utm_source: 'x' } });
    const ana = await signUp('ana@mail.dev', { origin: { utm_source: 'x' } });
    await signUp('qa@mail.dev');
    await signUp('someone@agency.dev');
    await signUp('tester@globetrot.test');

    // An admin whose address is not verified yet sees nothing.
    expect((await metrics(owner)).status).toBe(404);
    await database.db
      .update(schema.user)
      .set({ emailVerified: true })
      .where(eq(schema.user.email, 'owner@team.dev'));

    const response = await metrics(owner);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      accounts: { total: number };
      presales: {
        signups: { last7: { en: { total: number } } };
        byOrigin: { utmSource: { value: string | null }[] };
      };
    };
    expect(body.accounts.total).toBe(1);
    expect(body.presales.signups.last7.en.total).toBe(1);
    expect(body.presales.byOrigin.utmSource.map((row) => row.value)).toEqual(['x']);
    expect(JSON.stringify(body)).not.toContain('@');

    expect((await metrics(ana)).status).toBe(404);
  });
});
