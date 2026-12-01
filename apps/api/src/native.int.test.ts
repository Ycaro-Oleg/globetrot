// Native apps (ADR-0038): the signed session token as `Authorization: Bearer`, the language header, and the
// devices that receive notifications. Real routes, real Better Auth, real PostgreSQL.
import { randomBytes } from 'node:crypto';
import { createFakeEmail } from '@globetrot/application/testing';
import { createTestDatabase, type TestDatabase } from '@globetrot/db/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { loadApiConfig } from './config';
import { createServices } from './wire';

const PASSWORD = 'correct horse battery staple';
const TOKEN = 'ExponentPushToken[abcdefghij0123456789]';

const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

let addressCounter = 0;
const nextAddress = () => `198.51.100.${++addressCounter}`;

async function harness(requireVerifiedEmail = false) {
  const database = await createTestDatabase();
  databases.push(database);
  const config = loadApiConfig({
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    REQUIRE_VERIFIED_EMAIL: requireVerifiedEmail ? 'true' : 'false',
  });
  const email = createFakeEmail();
  const { app } = createServices(database.db, config, { email: email.port });
  const origin = config.auth.baseURL;

  /** A request the way the app sends it: no Origin, no cookie. */
  const native = (path: string, init: RequestInit = {}) =>
    app.request(`${origin}${path}`, {
      ...init,
      headers: { 'x-forwarded-for': nextAddress(), ...(init.headers as Record<string, string>) },
    });

  async function signUpNative(name: string, address: string, headers: Record<string, string> = {}) {
    return native('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ name, email: address, password: PASSWORD }),
    });
  }

  async function signInNative(address: string) {
    const response = await native('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: address, password: PASSWORD }),
    });
    expect(response.status).toBe(200);
    const token = response.headers.get('set-auth-token');
    expect(token).toBeTruthy();
    return token!;
  }

  return { app, origin, email, native, signUpNative, signInNative };
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('bearer sessions for native apps', () => {
  it('signs in without a cookie or Origin and authenticates /v1 with the token', async () => {
    const { native, signUpNative, signInNative } = await harness();
    expect((await signUpNative('Ana', 'ana@example.com')).status).toBe(200);
    const token = await signInNative('ana@example.com');

    const me = await native('/v1/me', { headers: bearer(token) });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ email: 'ana@example.com' });
  });

  it('refuses a tampered, unsigned or foreign token', async () => {
    const { native, signUpNative, signInNative } = await harness();
    await signUpNative('Ana', 'ana@example.com');
    const token = await signInNative('ana@example.com');
    const [raw = ''] = token.split('.');
    for (const forged of [`${token.slice(0, -4)}AAAA`, raw, 'not-a-token', `${raw}.forged`]) {
      expect((await native('/v1/me', { headers: bearer(forged) })).status).toBe(401);
    }
  });

  it('ends with sign-out: the same token no longer works', async () => {
    const { native, signUpNative, signInNative } = await harness();
    await signUpNative('Ana', 'ana@example.com');
    const token = await signInNative('ana@example.com');
    const out = await native('/api/auth/sign-out', {
      method: 'POST',
      headers: { ...bearer(token), 'content-type': 'application/json' },
      body: '{}',
    });
    expect(out.status).toBe(200);
    expect((await native('/v1/me', { headers: bearer(token) })).status).toBe(401);
  });

  it('keeps refusing an untrusted Origin, token or not', async () => {
    const { native, signUpNative, signInNative } = await harness();
    await signUpNative('Ana', 'ana@example.com');
    const token = await signInNative('ana@example.com');
    const response = await native('/v1/me/preferences', {
      method: 'PATCH',
      headers: {
        ...bearer(token),
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ locale: 'pt-BR' }),
    });
    expect(response.status).toBe(403);
  });
});

describe('the language of a native sign-up', () => {
  it('comes from X-Globetrot-Locale when no cookie is sent, for the account and the email', async () => {
    const { native, email, signUpNative, signInNative } = await harness(true);
    expect(
      (await signUpNative('Ana', 'ana@example.com', { 'x-globetrot-locale': 'pt-BR' })).status,
    ).toBe(200);
    await expect.poll(() => email.sent.length).toBe(1);
    expect(email.sent[0]?.locale).toBe('pt-BR');

    // Unverified, so sign in is refused; verify through the link the email carries, then read the settings.
    const link = new URL(String(email.sent[0]?.data.url));
    await native(`${link.pathname}${link.search}`);
    const token = await signInNative('ana@example.com');
    const preferences = await native('/v1/me/preferences', { headers: bearer(token) });
    expect(await preferences.json()).toMatchObject({ locale: 'pt-BR' });
  });

  it('ignores an unsupported value', async () => {
    const { native, signUpNative, signInNative } = await harness();
    await signUpNative('Ana', 'ana@example.com', { 'x-globetrot-locale': 'xx-YY' });
    const token = await signInNative('ana@example.com');
    const preferences = await native('/v1/me/preferences', { headers: bearer(token) });
    expect(await preferences.json()).toMatchObject({ locale: 'en' });
  });
});

describe('push tokens', () => {
  it('registers, refreshes, moves between accounts, and is removed with sign-out of the device', async () => {
    const { native, signUpNative, signInNative } = await harness();
    await signUpNative('Ana', 'ana@example.com');
    await signUpNative('Bruno', 'bruno@example.com');
    const ana = await signInNative('ana@example.com');
    const bruno = await signInNative('bruno@example.com');
    const put = (token: string, body: unknown) =>
      native('/v1/me/push-tokens', {
        method: 'PUT',
        headers: { ...bearer(token), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const remove = (token: string) =>
      native(`/v1/me/push-tokens/${encodeURIComponent(TOKEN)}`, {
        method: 'DELETE',
        headers: bearer(token),
      });

    expect((await put(ana, { token: TOKEN, platform: 'android' })).status).toBe(200);
    expect((await put(ana, { token: TOKEN, platform: 'android' })).status).toBe(200);
    expect((await put(ana, { token: 'nope', platform: 'android' })).status).toBe(422);
    expect((await put(ana, { token: TOKEN, platform: 'web' })).status).toBe(422);

    // The device signs in to Bruno: the token is now his, and Ana cannot remove it.
    expect((await put(bruno, { token: TOKEN, platform: 'android' })).status).toBe(200);
    expect((await remove(ana)).status).toBe(404);
    expect((await remove(bruno)).status).toBe(200);
    expect((await remove(bruno)).status).toBe(404);
  });

  it('lists the device in the export without the token, and goes with the account', async () => {
    const { native, signUpNative, signInNative } = await harness();
    await signUpNative('Ana', 'ana@example.com');
    const ana = await signInNative('ana@example.com');
    await native('/v1/me/push-tokens', {
      method: 'PUT',
      headers: { ...bearer(ana), 'content-type': 'application/json' },
      body: JSON.stringify({ token: TOKEN, platform: 'ios' }),
    });
    const exported = await (await native('/v1/me/export', { headers: bearer(ana) })).text();
    expect(exported).toContain('"notificationDevices"');
    expect(exported).toContain('"ios"');
    expect(exported).not.toContain(TOKEN);

    const deleted = await native('/v1/me', {
      method: 'DELETE',
      headers: { ...bearer(ana), 'content-type': 'application/json' },
      body: JSON.stringify({ confirmEmail: 'ana@example.com' }),
    });
    expect(deleted.status).toBe(200);
  });
});
