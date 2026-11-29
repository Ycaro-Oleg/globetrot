import { describe, expect, it } from 'vitest';
import { loadWorkerConfig } from './config';

const DATABASE_URL = 'postgres://globetrot:globetrot@localhost:5455/globetrot';
const production = {
  NODE_ENV: 'production',
  DATABASE_URL,
  BETTER_AUTH_URL: 'https://app.example.test',
  SMTP_HOST: 'smtp.example.test',
  EMAIL_FROM: 'Globetrot <hello@example.test>',
  S3_ENDPOINT: 'https://s3.example.test',
  S3_BUCKET: 'globetrot-photos',
  S3_ACCESS_KEY_ID: 'production-key',
  S3_SECRET_ACCESS_KEY: 'production-secret',
};

describe('worker settings', () => {
  it('work locally with only the database: hourly, Mailpit, the local web origin', () => {
    const config = loadWorkerConfig({ DATABASE_URL });
    expect(config.intervalMinutes).toBe(60);
    expect(config.appUrl).toBe('http://localhost:3000');
    expect(config.email).toMatchObject({ host: 'localhost', port: 1025 });
    expect(config.sentryDsn).toBeNull();
  });

  it('report errors to Sentry only when a DSN is set', () => {
    const dsn = 'https://public@o1.ingest.sentry.io/2';
    expect(loadWorkerConfig({ DATABASE_URL, SENTRY_DSN: dsn }).sentryDsn).toBe(dsn);
  });

  it('need a mail server and an https origin in production', () => {
    expect(loadWorkerConfig(production).email.host).toBe('smtp.example.test');
    expect(() => loadWorkerConfig({ ...production, SMTP_HOST: '' })).toThrow(/SMTP_HOST/);
    expect(() => loadWorkerConfig({ ...production, BETTER_AUTH_URL: 'http://x.test' })).toThrow(
      /https/,
    );
  });

  it('accept Resend’s API key instead of an SMTP server in production, but need one of them', () => {
    const key = 're_test_not_a_real_key_0000';
    const withoutSmtp = Object.fromEntries(
      Object.entries(production).filter(([name]) => name !== 'SMTP_HOST'),
    );
    expect(loadWorkerConfig({ ...withoutSmtp, RESEND_API_KEY: key }).email.resendApiKey).toBe(key);
    expect(() => loadWorkerConfig(withoutSmtp)).toThrow(
      /SMTP_HOST or RESEND_API_KEY is required in production/,
    );
    expect(loadWorkerConfig(production).email.resendApiKey).toBeUndefined();
  });

  it('pace Resend at 4 requests a second unless RESEND_MAX_PER_SECOND says otherwise (#218)', () => {
    expect(loadWorkerConfig(production).email.resendMaxPerSecond).toBe(4);
    expect(
      loadWorkerConfig({ ...production, RESEND_MAX_PER_SECOND: '2' }).email.resendMaxPerSecond,
    ).toBe(2);
    for (const bad of ['0', '101', '1.5', 'fast'])
      expect(() => loadWorkerConfig({ ...production, RESEND_MAX_PER_SECOND: bad })).toThrow(
        'RESEND_MAX_PER_SECOND must be a whole number from 1 to 100',
      );
  });

  it('refuse a bad interval', () => {
    expect(() => loadWorkerConfig({ DATABASE_URL, MAINTENANCE_INTERVAL_MINUTES: '0' })).toThrow();
  });
});
