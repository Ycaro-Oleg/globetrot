import { createHash } from 'node:crypto';
import { interestOriginSchema, type EmailPort, type EmailTemplate } from '@globetrot/application';
import {
  createAccountOriginRepository,
  createCooldown,
  createPreferencesRepository,
  schema,
  type Database,
} from '@globetrot/db';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@globetrot/domain';
import {
  COUNTRY_HEADER,
  detectLocale,
  isSupportedLocale,
  localeFromCookieHeader,
  startingCurrency,
  type SupportedLocale,
} from '@globetrot/i18n';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, getOAuthState } from 'better-auth/api';
import { bearer } from 'better-auth/plugins';
import type { AuthConfig } from './config';

/**
 * The `origin` a Google sign-up carried through the flow (`additionalData` on `/sign-in/social`, #202), read from
 * the OAuth state of the callback that creates the account. `undefined` outside an OAuth callback.
 */
async function oauthOrigin(): Promise<unknown> {
  try {
    const state = (await getOAuthState()) as { origin?: unknown } | null;
    return state?.origin;
  } catch {
    return undefined;
  }
}

export const MIN_PASSWORD_LENGTH = PASSWORD_MIN_LENGTH;
export const MAX_PASSWORD_LENGTH = PASSWORD_MAX_LENGTH;

/** Window of the rate limiter, in seconds. Limits are expressed per minute in the config. */
const RATE_LIMIT_WINDOW = 60;

/** The endpoints that make us send an email. Each has a per-address cooldown and a per-client limit. */
const EMAIL_REQUEST_PATHS = new Set(['/send-verification-email', '/request-password-reset']);

/**
 * Hops that sit between the client and the API on private networks: the web proxy and the hosting edge
 * (Railway reaches the web service from a private address). The client address is the rightmost
 * `X-Forwarded-For` entry that is not one of these, so a value the client put on the left is ignored.
 * Without this list Better Auth refuses any header with more than one entry and every client shares one
 * rate-limit bucket. See docs/architecture/authentication.md#which-client-address-counts-trust-model.
 */
export const TRUSTED_PROXY_RANGES = [
  '127.0.0.0/8',
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '100.64.0.0/10',
  '::1/128',
  'fc00::/7',
  'fe80::/10',
];

/**
 * The language a native app sends with sign-up and email requests (ADR-0038). Browsers send the language
 * cookie instead; an app cannot, because Better Auth refuses a cookie-carrying POST without a trusted `Origin`.
 */
export const LOCALE_HEADER = 'x-globetrot-locale';

/** The request's language: the cookie the web app sends, else the native app's header, else nothing. */
export function requestLocale(headers: Headers | undefined | null): SupportedLocale | null {
  if (!headers) return null;
  const fromCookie = localeFromCookieHeader(headers.get('cookie'));
  if (fromCookie) return fromCookie;
  const header = headers.get(LOCALE_HEADER)?.trim();
  return isSupportedLocale(header) ? header : null;
}

/**
 * The language for a request that names none, detected exactly as the web app detects it for its pages
 * (`detectLocale`: the browser's `Accept-Language`, then the edge's `cf-ipcountry`, then English). So an account made
 * from pages read in Portuguese, without ever choosing it, starts in Portuguese, and so does its first email.
 */
export function detectedLocale(headers: Headers | undefined | null): SupportedLocale {
  return detectLocale({
    acceptLanguage: headers?.get('accept-language'),
    country: headers?.get(COUNTRY_HEADER),
  });
}

/** A confirmation or reset email that could not be sent: the type, the error code and whose account. */
export interface EmailFailure {
  readonly template: EmailTemplate;
  readonly code: string;
  readonly userId: string;
}

export interface AuthDependencies {
  readonly email: EmailPort;
  /**
   * Called after a send failed (reported and counted by the caller). Its own failure is swallowed: the person
   * still sees "Sent", so the answer never says whether an account exists.
   */
  readonly onEmailFailure?: (failure: EmailFailure) => Promise<void> | void;
}

/**
 * The error's code when it looks like one (`ECONNREFUSED`, `EAUTH`…), else `unknown error`. It goes to the logs,
 * the audit table and error monitoring, so free text (which can quote an address or a link) never passes.
 */
export const errorCode = (error: unknown) => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code) ? code : 'unknown error';
};

/** Waitlist mode's answer to a sign-up (ADR-0045). */
const signUpClosed = () =>
  new APIError('FORBIDDEN', { code: 'SIGN_UP_CLOSED', message: 'Sign-up is closed for now' });

/**
 * Better Auth for Globetrot (ADR-0005): e-mail + password, cookie sessions (bearer for native apps, ADR-0038), rate limits stored in
 * PostgreSQL, e-mail verification and password reset. Passwords are hashed by Better Auth; nothing here
 * touches them. Never log tokens, passwords or e-mail addresses.
 */
export function createAuth(
  db: Database,
  config: AuthConfig,
  { email, onEmailFailure }: AuthDependencies,
) {
  const preferences = createPreferencesRepository(db);
  const origins = createAccountOriginRepository(db);
  const cooldown = createCooldown(db);

  /**
   * The language of an email: the stored preference when there is one, otherwise (at sign-up the row may not exist
   * yet) the language cookie sent with the request or the app's `X-Globetrot-Locale` header, otherwise the language
   * detected from the request as the web app detects it for its pages (`detectedLocale`).
   */
  async function localeFor(userId: string, request: Request | undefined): Promise<SupportedLocale> {
    const stored = await preferences.find(userId);
    if (stored && isSupportedLocale(stored.locale)) return stored.locale;
    return requestLocale(request?.headers) ?? detectedLocale(request?.headers);
  }

  /**
   * Sends in the background and returns at once. If the request waited for the mail server, an address that
   * has an account (a mail is sent) would answer more slowly than one that does not (nothing is sent), and
   * anyone could tell them apart by timing. Failures are logged with a code only (no address, no link), then
   * handed to `onEmailFailure`, which reports them to monitoring and counts them for the dashboard (#204).
   */
  function deliver(
    template: EmailTemplate,
    user: { id: string; email: string; name: string },
    url: string,
    request: Request | undefined,
    expiresInSeconds: number,
  ): void {
    void (async () => {
      try {
        const locale = await localeFor(user.id, request);
        await email.send({
          to: user.email,
          template,
          locale,
          data: { url, name: user.name, expiresInHours: expiresInSeconds / 3600 },
        });
      } catch (error) {
        const code = errorCode(error);
        console.error(`could not send the ${template} email (${code})`);
        try {
          await onEmailFailure?.({ template, code, userId: user.id });
        } catch (failure) {
          console.error(`could not record the failed ${template} email (${errorCode(failure)})`);
        }
      }
    })();
  }

  return betterAuth({
    appName: 'Globetrot',
    baseURL: config.baseURL,
    secret: config.secret,
    trustedOrigins: [...config.trustedOrigins],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      autoSignIn: true,
      // A password sign-in needs a verified address (refused with EMAIL_NOT_VERIFIED). Google counts as verified.
      requireEmailVerification: config.requireVerifiedEmail,
      // The reset token lives in the `verification` table and is deleted when used: it works once.
      resetPasswordTokenExpiresIn: config.resetPasswordExpiresIn,
      // A reset ends every session of the account, so whoever had the old password is signed out.
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }, request) => {
        deliver('resetPassword', user, url, request, config.resetPasswordExpiresIn);
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      // Following the link signs the person in. Opening it again changes nothing and signs nobody in.
      autoSignInAfterVerification: true,
      expiresIn: config.verificationExpiresIn,
      sendVerificationEmail: async ({ user, url }, request) => {
        deliver('verifyEmail', user, url, request, config.verificationExpiresIn);
      },
    },
    // Google only when both credentials are configured. The redirect URI Google must allow is
    // `<BETTER_AUTH_URL>/api/auth/callback/google` (the web origin, which proxies /api/auth/*).
    ...(config.google
      ? {
          socialProviders: {
            google: {
              clientId: config.google.clientId,
              clientSecret: config.google.clientSecret,
            },
          },
        }
      : {}),
    account: {
      // A Google identity links to an existing account only when Google reports the address as verified and it
      // equals the account's address; otherwise sign-in fails with an explicit error. No provider is trusted to
      // skip that check, and an address that differs is never linked.
      accountLinking: { enabled: true, trustedProviders: [], allowDifferentEmails: false },
    },
    // A failed callback (denied consent, bad state, a refused link) lands on the sign-in page with a short code,
    // never an error page with details.
    onAPIError: { errorURL: `${config.baseURL}/login` },
    session: {
      expiresIn: config.sessionExpiresIn,
      updateAge: config.sessionUpdateAge,
    },
    // Enabled explicitly: by default Better Auth only limits in production. Counters live in PostgreSQL.
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: RATE_LIMIT_WINDOW,
      max: 100,
      customRules: {
        '/sign-in/email': { window: RATE_LIMIT_WINDOW, max: config.signInAttemptsPerMinute },
        '/sign-up/email': { window: RATE_LIMIT_WINDOW, max: config.signUpAttemptsPerMinute },
        '/send-verification-email': {
          window: RATE_LIMIT_WINDOW,
          max: config.emailRequestsPerMinute,
        },
        '/request-password-reset': {
          window: RATE_LIMIT_WINDOW,
          max: config.emailRequestsPerMinute,
        },
      },
    },
    advanced: {
      cookiePrefix: 'globetrot',
      useSecureCookies: config.secureCookies,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
      ipAddress: {
        ipAddressHeaders: [config.clientIpHeader],
        trustedProxies: TRUSTED_PROXY_RANGES,
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Waitlist mode (ADR-0045): no account is made by any path, Google's first sign-in included. The e-mail
          // sign-up is refused earlier, in `hooks.before`, for every address alike.
          before: async () => {
            if (!config.signUpOpen) throw signUpClosed();
          },
          // A new account starts with the language the person was using: the language cookie the web app sends
          // along (or the native app's `X-Globetrot-Locale` header), else the language detected from the same
          // request, as the web app detected it for the pages they were reading (`detectedLocale`). Its currency
          // starts as the pages showed it (`startingCurrency`, ADR-0043). Everything else takes the defaults (no
          // country, nationality or time zone). If this fails the account still
          // exists and `getPreferences` falls back to the same defaults, so sign-up must not fail because of it.
          after: async (created, context) => {
            const locale =
              requestLocale(context?.headers) ??
              requestLocale(context?.request?.headers) ??
              detectedLocale(context?.headers ?? context?.request?.headers);
            try {
              await preferences.createDefaults(
                created.id,
                { locale, currency: startingCurrency(locale) },
                new Date(),
              );
            } catch (error) {
              console.error(`could not record the sign-up language (${errorCode(error)})`);
            }
            // Where the first visit came from (#202): the sign-up's optional `origin`, with the same rules as the
            // interest list's, or, for a Google sign-up, the `origin` the flow carried in its state
            // (`additionalData`, client-supplied like the body, so it is checked the same way). One that breaks the
            // rules is dropped, never a reason to refuse the sign-up.
            const origin = interestOriginSchema.safeParse(
              (context?.body as { origin?: unknown } | undefined)?.origin ?? (await oauthOrigin()),
            );
            if (origin.success) {
              try {
                await origins.record(created.id, origin.data, new Date());
              } catch (error) {
                console.error(`could not record the sign-up origin (${errorCode(error)})`);
              }
            }
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Refused before anything is looked up, so the answer is the same whether the address has an account.
        if (!config.signUpOpen && ctx.path === '/sign-up/email') throw signUpClosed();
        const body = ctx.body as { email?: unknown } | undefined;
        if (!body || typeof body.email !== 'string') return;

        // E-mail addresses are trimmed (Better Auth lower-cases them) so " Ana@Example.com " and
        // "ana@example.com" are the same account instead of a validation error.
        const address = body.email.trim();

        // One email per address every `emailCooldownSeconds`, whoever asks and from wherever. It applies to the
        // address as typed, **whether or not an account exists**, so the answer (200, or 429 with the same
        // wait) never tells an unknown address from a known one.
        if (EMAIL_REQUEST_PATHS.has(ctx.path)) {
          const digest = createHash('sha256').update(address.toLowerCase()).digest('hex');
          const wait = await cooldown.acquire(
            `email-cooldown:${ctx.path}:${digest}`,
            config.emailCooldownSeconds,
            Date.now(),
          );
          if (wait > 0) {
            throw new APIError(
              'TOO_MANY_REQUESTS',
              { code: 'EMAIL_COOLDOWN', message: 'Please wait before asking for another email' },
              { 'Retry-After': String(wait) },
            );
          }
        }

        if (body.email !== address) {
          return { context: { ...ctx, body: { ...body, email: address } } };
        }
      }),
    },
    // Native apps (ADR-0038) send the signed session token as `Authorization: Bearer` instead of the cookie, and
    // read it from the `set-auth-token` header of the sign-in answer. Only a signed token is accepted: the raw
    // token alone, or anything else in that header, authenticates nobody. Browsers keep using the cookie.
    plugins: [bearer({ requireSignature: true })],
    logger: { level: 'warn' },
  });
}

export type Auth = ReturnType<typeof createAuth>;
