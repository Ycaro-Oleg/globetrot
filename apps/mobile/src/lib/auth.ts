/**
 * The app's calls to Better Auth (`/api/auth/*` through the web origin, ADR-0039). No cookies and no `Origin`:
 * the session is the signed token from the `set-auth-token` header, sent back as `Authorization: Bearer`.
 * Results are values, never thrown errors, so a screen can always render something. Passwords only travel in the
 * JSON body.
 */
import type { SupportedLocale } from '@globetrot/i18n';

export const LOCALE_HEADER = 'X-Globetrot-Locale';

export type AuthError =
  'invalid' | 'exists' | 'notVerified' | 'tooMany' | 'weak' | 'network' | 'unknown';

export type AuthResult<T> = { ok: true; value: T } | { ok: false; error: AuthError };

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Better Auth's codes, mapped to what a screen says. */
export function authErrorFrom(status: number, code: string | undefined): AuthError {
  if (status === 429) return 'tooMany';
  switch (code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'invalid';
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'exists';
    case 'EMAIL_NOT_VERIFIED':
      return 'notVerified';
    case 'PASSWORD_TOO_SHORT':
    case 'PASSWORD_TOO_LONG':
      return 'weak';
    case 'EMAIL_COOLDOWN':
      return 'tooMany';
    default:
      return status === 401 ? 'invalid' : 'unknown';
  }
}

export function createAuthApi(
  origin: string,
  locale: () => SupportedLocale,
  fetchImpl: FetchLike = fetch,
) {
  async function post<T>(
    path: string,
    body: unknown,
    token?: string,
  ): Promise<AuthResult<{ data: T; token: string | null }>> {
    let response: Response;
    try {
      response = await fetchImpl(`${origin}/api/auth${path}`, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'content-type': 'application/json',
          [LOCALE_HEADER]: locale(),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    } catch {
      return { ok: false, error: 'network' };
    }
    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok) {
      const code = typeof payload?.code === 'string' ? payload.code : undefined;
      return { ok: false, error: authErrorFrom(response.status, code) };
    }
    return {
      ok: true,
      value: { data: (payload ?? {}) as T, token: response.headers.get('set-auth-token') },
    };
  }

  return {
    /** A session token, or the reason there is none. */
    async signIn(email: string, password: string): Promise<AuthResult<string>> {
      const result = await post('/sign-in/email', { email: email.trim(), password });
      if (!result.ok) return result;
      return result.value.token
        ? { ok: true, value: result.value.token }
        : { ok: false, error: 'unknown' };
    },
    /** `token` is null while the address still has to be confirmed (no session yet). */
    async signUp(
      name: string,
      email: string,
      password: string,
    ): Promise<AuthResult<string | null>> {
      const result = await post('/sign-up/email', {
        name: name.trim(),
        email: email.trim(),
        password,
        callbackURL: '/email-verified',
      });
      return result.ok ? { ok: true, value: result.value.token } : result;
    },
    /**
     * "Continue with Google" on Android: the ID token from the native sign-in, verified by the server against the
     * web client id. Google counts as a confirmed email, so there is no waiting for a link.
     */
    async signInWithGoogle(idToken: string): Promise<AuthResult<string>> {
      const result = await post('/sign-in/social', {
        provider: 'google',
        idToken: { token: idToken },
      });
      if (!result.ok) return result;
      return result.value.token
        ? { ok: true, value: result.value.token }
        : { ok: false, error: 'unknown' };
    },
    async resendVerification(email: string): Promise<AuthResult<null>> {
      const result = await post('/send-verification-email', {
        email: email.trim(),
        callbackURL: '/email-verified',
      });
      return result.ok ? { ok: true, value: null } : result;
    },
    async requestReset(email: string): Promise<AuthResult<null>> {
      const result = await post('/request-password-reset', {
        email: email.trim(),
        redirectTo: `${origin}/reset-password`,
      });
      return result.ok ? { ok: true, value: null } : result;
    },
    async signOut(token: string): Promise<void> {
      await post('/sign-out', {}, token);
    },
  };
}

export type AuthApi = ReturnType<typeof createAuthApi>;
