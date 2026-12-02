import { authErrorFrom, createAuthApi } from './auth';

const respond = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

describe('auth api', () => {
  it('sends no cookie, the language header and reads the bearer token from set-auth-token', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const api = createAuthApi(
      'https://example.test',
      () => 'pt-BR',
      async (url, init) => {
        calls.push({ url, init });
        return respond(200, { token: 'raw' }, { 'set-auth-token': 'signed.token' });
      },
    );
    const result = await api.signIn(' ana@example.com ', 'secret-password');
    expect(result).toEqual({ ok: true, value: 'signed.token' });
    expect(calls[0]?.url).toBe('https://example.test/api/auth/sign-in/email');
    expect(calls[0]?.init.credentials).toBe('omit');
    expect((calls[0]?.init.headers as Record<string, string>)['X-Globetrot-Locale']).toBe('pt-BR');
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ email: 'ana@example.com' });
  });

  it('reports a sign-up that still needs the email confirmed as no token', async () => {
    const api = createAuthApi(
      'https://example.test',
      () => 'en',
      async () => respond(200, { token: null }),
    );
    expect(await api.signUp('Ana', 'ana@example.com', 'long enough')).toEqual({
      ok: true,
      value: null,
    });
  });

  it('maps failures to what the screen says', async () => {
    expect(authErrorFrom(401, 'INVALID_EMAIL_OR_PASSWORD')).toBe('invalid');
    expect(authErrorFrom(403, 'EMAIL_NOT_VERIFIED')).toBe('notVerified');
    expect(authErrorFrom(422, 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL')).toBe('exists');
    expect(authErrorFrom(429, undefined)).toBe('tooMany');
    const offline = createAuthApi(
      'https://example.test',
      () => 'en',
      async () => {
        throw new Error('offline');
      },
    );
    expect(await offline.signIn('a@b.c', 'x')).toEqual({ ok: false, error: 'network' });
  });
});

describe('Google on Android', () => {
  it('sends the ID token to the social sign-in and reads the bearer token', async () => {
    let body: unknown;
    const api = createAuthApi(
      'https://example.test',
      () => 'en',
      async (url, init) => {
        expect(url).toBe('https://example.test/api/auth/sign-in/social');
        body = JSON.parse(String(init.body));
        return respond(
          200,
          { redirect: false, token: 'raw' },
          { 'set-auth-token': 'signed.google' },
        );
      },
    );
    expect(await api.signInWithGoogle('id.token.jwt')).toEqual({
      ok: true,
      value: 'signed.google',
    });
    expect(body).toEqual({ provider: 'google', idToken: { token: 'id.token.jwt' } });
  });
});
