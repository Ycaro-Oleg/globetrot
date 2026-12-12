import { describe, expect, it } from 'vitest';
import { ApiConfigError, INSECURE_DEV_SECRET, loadApiConfig, MIN_SECRET_LENGTH } from './config';

const DATABASE_URL = 'postgres://globetrot:globetrot@localhost:5455/globetrot';
const STRONG_SECRET = 'a'.repeat(MIN_SECRET_LENGTH);
const production = (extra: Record<string, string> = {}) => ({
  NODE_ENV: 'production',
  DATABASE_URL,
  BETTER_AUTH_URL: 'https://app.example.test',
  BETTER_AUTH_SECRET: STRONG_SECRET,
  SMTP_HOST: 'smtp.example.test',
  EMAIL_FROM: 'Globetrot <hello@example.test>',
  S3_ENDPOINT: 'https://s3.example.test',
  S3_BUCKET: 'globetrot-photos',
  S3_ACCESS_KEY_ID: 'production-key',
  S3_SECRET_ACCESS_KEY: 'production-secret',
  CLIENT_IP_HEADER: 'x-real-ip',
  ...extra,
});

describe('development defaults', () => {
  const config = loadApiConfig({ DATABASE_URL });

  it('work with only DATABASE_URL, using the public development secret', () => {
    expect(config.nodeEnv).toBe('development');
    expect(config.isProduction).toBe(false);
    expect(config.usingInsecureSecret).toBe(true);
    expect(config.auth.secret).toBe(INSECURE_DEV_SECRET);
    expect(config.auth.secureCookies).toBe(false);
    expect(config.databaseUrl).toBe(DATABASE_URL);
  });

  it('document their values: web origin, 30-day sessions renewed daily, 5 attempts a minute, port 4000', () => {
    expect(config.auth.baseURL).toBe('http://localhost:3000');
    expect(config.auth.trustedOrigins).toEqual(['http://localhost:3000']);
    expect(config.auth.sessionExpiresIn).toBe(60 * 60 * 24 * 30);
    expect(config.auth.sessionUpdateAge).toBe(60 * 60 * 24);
    expect(config.auth.signInAttemptsPerMinute).toBe(5);
    expect(config.auth.signUpAttemptsPerMinute).toBe(5);
    expect(config.port).toBe(4000);
  });
});

describe('environment parsing', () => {
  it.each([
    ['production', 'production'],
    ['test', 'test'],
    ['development', 'development'],
    ['staging', 'development'],
    [undefined, 'development'],
  ])('maps NODE_ENV=%s to %s', (value, expected) => {
    const env =
      value === 'production'
        ? production()
        : { DATABASE_URL, ...(value ? { NODE_ENV: value } : {}) };
    expect(loadApiConfig(env).nodeEnv).toBe(expected);
  });

  it.each([
    [undefined, false],
    ['', false],
    ['false', false],
    ['TRUE', false],
    ['1', false],
    ['true', true],
  ])('opens the interest list only for FEATURE_INTEREST_LIST=true (%s)', (value, open) => {
    const env = { DATABASE_URL, ...(value === undefined ? {} : { FEATURE_INTEREST_LIST: value }) };
    expect(loadApiConfig(env).interestList.open).toBe(open);
  });

  it.each([
    [undefined, false],
    ['TRUE', false],
    ['true', true],
  ])(
    'closes sign-up and payments and opens the list only for FEATURE_WAITLIST=true (%s)',
    (value, on) => {
      const config = loadApiConfig({
        DATABASE_URL,
        ...(value === undefined ? {} : { FEATURE_WAITLIST: value }),
      });
      expect(config.waitlist).toBe(on);
      expect(config.auth.signUpOpen).toBe(!on);
      expect(config.interestList.open).toBe(on);
    },
  );

  it('prefers PORT (set by the platform) over API_PORT (local .env)', () => {
    expect(loadApiConfig({ DATABASE_URL, API_PORT: '4100' }).port).toBe(4100);
    expect(loadApiConfig({ DATABASE_URL, API_PORT: '4100', PORT: '8080' }).port).toBe(8080);
  });

  it('treats an empty value (KEY= in a .env file) as unset', () => {
    const config = loadApiConfig({
      DATABASE_URL,
      BETTER_AUTH_SECRET: '',
      BETTER_AUTH_URL: '',
      PORT: '',
    });
    expect(config.usingInsecureSecret).toBe(true);
    expect(config.auth.baseURL).toBe('http://localhost:3000');
    expect(config.port).toBe(4000);
  });

  it('turns TRUSTED_ORIGINS into unique origins, always including the web origin', () => {
    const config = loadApiConfig({
      DATABASE_URL,
      BETTER_AUTH_URL: 'http://localhost:3000/some/path',
      TRUSTED_ORIGINS:
        ' http://localhost:3000 , https://preview.example.test/app,,https://preview.example.test ',
    });
    expect(config.auth.baseURL).toBe('http://localhost:3000');
    expect(config.auth.trustedOrigins).toEqual([
      'http://localhost:3000',
      'https://preview.example.test',
    ]);
  });

  it('applies numeric overrides', () => {
    const config = loadApiConfig({
      DATABASE_URL,
      SESSION_EXPIRES_IN_SECONDS: '3600',
      SESSION_UPDATE_AGE_SECONDS: '600',
      AUTH_SIGN_IN_ATTEMPTS_PER_MINUTE: '3',
      AUTH_SIGN_UP_ATTEMPTS_PER_MINUTE: '2',
    });
    expect(config.auth).toMatchObject({
      sessionExpiresIn: 3600,
      sessionUpdateAge: 600,
      signInAttemptsPerMinute: 3,
      signUpAttemptsPerMinute: 2,
    });
  });

  it.each([
    ['SESSION_EXPIRES_IN_SECONDS', '10'],
    ['SESSION_UPDATE_AGE_SECONDS', 'soon'],
    ['AUTH_SIGN_IN_ATTEMPTS_PER_MINUTE', '0'],
    ['PORT', '70000'],
    ['BETTER_AUTH_URL', 'not a url'],
  ])('rejects an invalid %s and names it', (key, value) => {
    expect(() => loadApiConfig({ DATABASE_URL, [key]: value })).toThrow(ApiConfigError);
    expect(() => loadApiConfig({ DATABASE_URL, [key]: value })).toThrow(new RegExp(key));
  });

  it('rejects a TRUSTED_ORIGINS entry that is not a URL', () => {
    expect(() =>
      loadApiConfig({ DATABASE_URL, TRUSTED_ORIGINS: 'https://ok.example.test,nope' }),
    ).toThrow(/TRUSTED_ORIGINS/);
  });

  it('requires a valid DATABASE_URL', () => {
    expect(() => loadApiConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadApiConfig({ DATABASE_URL: 'mysql://localhost/app' })).toThrow(/DATABASE_URL/);
  });
});

describe('production refuses to start with an unsafe setup', () => {
  it('accepts a strong secret over https', () => {
    const config = loadApiConfig(production());
    expect(config.isProduction).toBe(true);
    expect(config.usingInsecureSecret).toBe(false);
    expect(config.auth.secureCookies).toBe(true);
    expect(config.auth.secret).toBe(STRONG_SECRET);
  });

  it('refuses a missing secret', () => {
    const env: Record<string, string | undefined> = production();
    delete env.BETTER_AUTH_SECRET;
    expect(() => loadApiConfig(env)).toThrow(/BETTER_AUTH_SECRET is required in production/);
    expect(() => loadApiConfig({ ...env, BETTER_AUTH_SECRET: '' })).toThrow(
      /required in production/,
    );
  });

  it('refuses the public development secret (what a copied .env.example contains)', () => {
    expect(() => loadApiConfig(production({ BETTER_AUTH_SECRET: INSECURE_DEV_SECRET }))).toThrow(
      /must not be the public development secret/,
    );
  });

  it('refuses a secret that is too short', () => {
    expect(() =>
      loadApiConfig(production({ BETTER_AUTH_SECRET: 'a'.repeat(MIN_SECRET_LENGTH - 1) })),
    ).toThrow(/at least 32 characters/);
  });

  it('refuses an http base URL, because session cookies are Secure there', () => {
    expect(() => loadApiConfig(production({ BETTER_AUTH_URL: 'http://app.example.test' }))).toThrow(
      /must use https/,
    );
  });

  it('never repeats the secret in an error message', () => {
    const leaked = 'hunter2-hunter2';
    try {
      loadApiConfig(production({ BETTER_AUTH_SECRET: leaked }));
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain(leaked);
    }
  });
});

describe('email and verification settings', () => {
  const dev = (extra: Record<string, string> = {}) => loadApiConfig({ DATABASE_URL, ...extra });

  it('defaults to Mailpit, a verified-email requirement and the documented lifetimes', () => {
    const config = dev();
    expect(config.email).toEqual({
      host: 'localhost',
      port: 1025,
      from: 'Globetrot <hello@globetrot.local>',
      user: undefined,
      password: undefined,
      resendMaxPerSecond: 4,
    });
    expect(config.auth).toMatchObject({
      requireVerifiedEmail: true,
      verificationExpiresIn: 24 * 60 * 60,
      resetPasswordExpiresIn: 60 * 60,
      emailCooldownSeconds: 30,
      emailRequestsPerMinute: 5,
    });
  });

  it('reads every setting, and the verified-email requirement can be turned off', () => {
    const config = dev({
      REQUIRE_VERIFIED_EMAIL: 'false',
      VERIFICATION_EXPIRES_IN_SECONDS: '600',
      RESET_PASSWORD_EXPIRES_IN_SECONDS: '300',
      EMAIL_COOLDOWN_SECONDS: '45',
      AUTH_EMAIL_REQUESTS_PER_MINUTE: '3',
      SMTP_HOST: 'smtp.example.test',
      SMTP_PORT: '587',
      SMTP_USER: 'mailer',
      SMTP_PASSWORD: 'not-a-real-password',
      EMAIL_FROM: 'Globetrot <no-reply@example.test>',
    });
    expect(config.auth).toMatchObject({
      requireVerifiedEmail: false,
      verificationExpiresIn: 600,
      resetPasswordExpiresIn: 300,
      emailCooldownSeconds: 45,
      emailRequestsPerMinute: 3,
    });
    expect(config.email).toEqual({
      host: 'smtp.example.test',
      port: 587,
      from: 'Globetrot <no-reply@example.test>',
      user: 'mailer',
      password: 'not-a-real-password',
      resendMaxPerSecond: 4,
    });
  });

  it.each([
    ['REQUIRE_VERIFIED_EMAIL', 'maybe'],
    ['VERIFICATION_EXPIRES_IN_SECONDS', '0'],
    ['RESET_PASSWORD_EXPIRES_IN_SECONDS', '-5'],
    ['EMAIL_COOLDOWN_SECONDS', '0'],
    ['AUTH_EMAIL_REQUESTS_PER_MINUTE', '0'],
    ['SMTP_PORT', '70000'],
  ])('refuses %s=%s, naming the setting', (name, value) => {
    expect(() => dev({ [name]: value })).toThrow(new RegExp(name));
  });

  it('requires a real mail server and sender in production, because the defaults never reach an inbox', () => {
    const without = (name: string) => {
      const env: Record<string, string | undefined> = production();
      delete env[name];
      return env;
    };
    expect(() => loadApiConfig(without('SMTP_HOST'))).toThrow(
      /SMTP_HOST or RESEND_API_KEY is required in production/,
    );
    expect(() => loadApiConfig(without('EMAIL_FROM'))).toThrow(
      /EMAIL_FROM is required in production/,
    );
    expect(() => loadApiConfig({ ...production(), SMTP_HOST: '' })).toThrow(/SMTP_HOST/);
    expect(loadApiConfig(production()).email.host).toBe('smtp.example.test');
    expect(loadApiConfig(production()).email.resendApiKey).toBeUndefined();
  });

  it('accepts Resend’s API key instead of an SMTP server in production, and never names the key', () => {
    const key = 're_test_not_a_real_key_0000';
    const env: Record<string, string | undefined> = production({ RESEND_API_KEY: key });
    delete env.SMTP_HOST;
    const config = loadApiConfig(env);
    expect(config.email.resendApiKey).toBe(key);
    // EMAIL_FROM is still required, and the error does not quote the key.
    delete env.EMAIL_FROM;
    let message = '';
    try {
      loadApiConfig(env);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/EMAIL_FROM is required in production/);
    expect(message).not.toContain(key);
  });

  it('paces Resend at 4 requests a second unless RESEND_MAX_PER_SECOND says otherwise (#218)', () => {
    expect(loadApiConfig(production()).email.resendMaxPerSecond).toBe(4);
    expect(loadApiConfig(production({ RESEND_MAX_PER_SECOND: '2' })).email.resendMaxPerSecond).toBe(
      2,
    );
    for (const bad of ['0', '101', '1.5', 'fast'])
      expect(() => loadApiConfig(production({ RESEND_MAX_PER_SECOND: bad }))).toThrow(
        /RESEND_MAX_PER_SECOND/,
      );
  });

  it('requires CLIENT_IP_HEADER in production, so the rate limits never fall back to a header the edge passes through', () => {
    const env: Record<string, string | undefined> = production();
    delete env.CLIENT_IP_HEADER;
    expect(() => loadApiConfig(env)).toThrow(/CLIENT_IP_HEADER is required in production/);
    expect(() => loadApiConfig({ ...production(), CLIENT_IP_HEADER: '' })).toThrow(
      /CLIENT_IP_HEADER is required in production/,
    );
    expect(loadApiConfig(production()).auth.clientIpHeader).toBe('x-real-ip');
    // Development and tests keep the default, so local runs need no setting.
    expect(loadApiConfig({ DATABASE_URL }).auth.clientIpHeader).toBe('x-forwarded-for');
  });

  it('refuses a CLIENT_IP_HEADER that is not a lowercase header name', () => {
    expect(() => loadApiConfig(production({ CLIENT_IP_HEADER: 'X-Real-IP' }))).toThrow(
      /CLIENT_IP_HEADER/,
    );
    expect(() =>
      loadApiConfig(production({ CLIENT_IP_HEADER: 'x-real-ip, x-forwarded-for' })),
    ).toThrow(/CLIENT_IP_HEADER/);
  });

  it('requires real object storage in production, never the local credentials', () => {
    for (const name of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) {
      const env: Record<string, string | undefined> = production();
      delete env[name];
      expect(() => loadApiConfig(env)).toThrow(new RegExp(`${name} is required in production`));
    }
    expect(() => loadApiConfig(production({ S3_ACCESS_KEY_ID: 'globetrot-dev' }))).toThrow(
      /local development ones/,
    );
    expect(loadApiConfig(production()).storage).toMatchObject({
      endpoint: 'https://s3.example.test',
      bucket: 'globetrot-photos',
    });
  });
});

describe('Google sign-in settings', () => {
  const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/db' };

  it('is off with no credentials', () => {
    expect(loadApiConfig(base).auth.google).toBeNull();
    expect(
      loadApiConfig({ ...base, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' }).auth.google,
    ).toBeNull();
  });

  it('is on with both credentials', () => {
    const config = loadApiConfig({
      ...base,
      GOOGLE_CLIENT_ID: 'id.apps.example',
      GOOGLE_CLIENT_SECRET: 'secret-value',
    });
    expect(config.auth.google).toEqual({
      clientId: 'id.apps.example',
      clientSecret: 'secret-value',
    });
  });

  it.each([{ GOOGLE_CLIENT_ID: 'id' }, { GOOGLE_CLIENT_SECRET: 'secret-value' }])(
    'refuses to start with only one of the two (%j), naming the settings and never a value',
    (env) => {
      const attempt = () => loadApiConfig({ ...base, ...env });
      expect(attempt).toThrow(/GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together/);
      expect(attempt).not.toThrow(/secret-value/);
    },
  );
});

describe('monitoring and the backup AI provider', () => {
  it('are off without settings', () => {
    const config = loadApiConfig({ DATABASE_URL });
    expect(config.sentryDsn).toBeNull();
    expect(config.aiFallback).toBeNull();
  });

  it('turn on with a DSN and an Anthropic key, defaulting to Claude Haiku', () => {
    const config = loadApiConfig({
      DATABASE_URL,
      SENTRY_DSN: 'https://public@o1.ingest.sentry.io/2',
      ANTHROPIC_API_KEY: 'test-key',
    });
    expect(config.sentryDsn).toBe('https://public@o1.ingest.sentry.io/2');
    expect(config.aiFallback).toEqual({
      apiKey: 'test-key',
      baseUrl: 'https://api.anthropic.com',
      model: 'claude-haiku-5-5',
    });
  });
});

describe('Stripe', () => {
  const stripe = (key = 'sk_test_abc123') => ({
    STRIPE_SECRET_KEY: key,
    STRIPE_WEBHOOK_SECRET: 'whsec_abc',
    STRIPE_PRICE_EXPLORER_MONTHLY: 'price_em',
    STRIPE_PRICE_EXPLORER_YEARLY: 'price_ey',
    STRIPE_PRICE_VOYAGER_MONTHLY: 'price_vm',
    STRIPE_PRICE_VOYAGER_YEARLY: 'price_vy',
    STRIPE_PRICE_TOP_UP: 'price_top',
    STRIPE_PRICE_TRIP_PASS: 'price_pass',
  });

  it('is off without settings, and on with all of them', () => {
    expect(loadApiConfig({ DATABASE_URL }).stripe).toBeNull();
    expect(loadApiConfig({ DATABASE_URL, ...stripe() }).stripe).toMatchObject({
      prices: {
        USD: { voyager: { year: 'price_vy' }, topUp: 'price_top', tripPass: 'price_pass' },
        // Without prices in reais, a BRL checkout uses the USD ones.
        BRL: { voyager: { year: 'price_vy' }, tripPass: 'price_pass' },
      },
      returnOrigin: 'http://localhost:3000',
    });
  });

  it('takes prices in reais when they are set', () => {
    const config = loadApiConfig({
      DATABASE_URL,
      ...stripe(),
      STRIPE_PRICE_EXPLORER_MONTHLY_BRL: 'price_em_brl',
      STRIPE_PRICE_TRIP_PASS_BRL: 'price_pass_brl',
    });
    expect(config.stripe?.prices.BRL).toMatchObject({
      explorer: { month: 'price_em_brl', year: 'price_ey' },
      tripPass: 'price_pass_brl',
    });
  });

  it('refuses half a setup, naming what is missing but never a value', () => {
    const partial: Record<string, string> = { ...stripe() };
    delete partial.STRIPE_PRICE_TOP_UP;
    const attempt = () => loadApiConfig({ DATABASE_URL, ...partial });
    expect(attempt).toThrow(/missing: STRIPE_PRICE_TOP_UP/);
    expect(attempt).not.toThrow(/sk_test_abc123/);
  });

  it('takes live keys only in production, and only real-looking secrets', () => {
    expect(() => loadApiConfig({ DATABASE_URL, ...stripe('sk_live_abc') })).toThrow(ApiConfigError);
    expect(loadApiConfig(production(stripe('sk_live_abc'))).stripe?.secretKey).toBe('sk_live_abc');
    expect(() => loadApiConfig({ DATABASE_URL, ...stripe('pk_test_abc') })).toThrow(
      /not a Stripe secret/,
    );
    expect(() =>
      loadApiConfig({ DATABASE_URL, ...stripe(), STRIPE_WEBHOOK_SECRET: 'nope' }),
    ).toThrow(/whsec_/);
  });
});

describe('the internal dashboard', () => {
  it('lists admin addresses in lower case, and nobody without the setting', () => {
    expect(loadApiConfig({ DATABASE_URL }).adminEmails).toEqual([]);
    expect(
      loadApiConfig({ DATABASE_URL, ADMIN_EMAILS: ' Owner@Example.com, ,b@example.com ' })
        .adminEmails,
    ).toEqual(['owner@example.com', 'b@example.com']);
  });

  it('leaves out the admins and METRICS_EXCLUDED_EMAILS from the counts', () => {
    expect(loadApiConfig({ DATABASE_URL }).internalAccounts).toEqual({
      addresses: [],
      domains: [],
    });
    expect(
      loadApiConfig({
        DATABASE_URL,
        ADMIN_EMAILS: 'owner@team.dev',
        METRICS_EXCLUDED_EMAILS: ' QA@Mail.dev, *@Agency.dev ',
      }).internalAccounts,
    ).toEqual({ addresses: ['owner@team.dev', 'qa@mail.dev'], domains: ['agency.dev'] });
  });

  it('refuses an excluded entry that is neither an address nor *@domain, without quoting it', () => {
    expect(() =>
      loadApiConfig({ DATABASE_URL, METRICS_EXCLUDED_EMAILS: 'qa@mail.dev, agency.dev' }),
    ).toThrow(/^METRICS_EXCLUDED_EMAILS must be comma-separated exact addresses or \*@domain$/);
  });
});

describe('bookings by email', () => {
  it('stay off without the secret and the domain, and on with both', () => {
    expect(loadApiConfig({ DATABASE_URL }).inboundEmail).toBeNull();
    expect(
      loadApiConfig({
        DATABASE_URL,
        INBOUND_EMAIL_SECRET: 'a-long-shared-secret-1234567890',
        INBOUND_EMAIL_DOMAIN: 'in.example.com',
      }).inboundEmail,
    ).toEqual({
      secret: 'a-long-shared-secret-1234567890',
      domain: 'in.example.com',
      local: 'trips',
    });
  });
});
