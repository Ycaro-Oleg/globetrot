import {
  createCountdownNotices,
  createDepartureReminders,
  createErrorReporter,
  createMaintenance,
  createNotifier,
  createTrialReminders,
  createWeeklyReminders,
  emailErrorCode,
  type EmailSendFailure,
} from '@globetrot/application';
import {
  connectDatabase,
  createDepartureNoticeRepository,
  createEmailFailureLog,
  createMaintenanceRepository,
  createNoticeRepository,
  createPushRepository,
  createWeeklyNoticeRepository,
} from '@globetrot/db';
import { createEmail } from '@globetrot/mailer';
import { createExpoPush } from '@globetrot/push';
import { createS3Storage } from '@globetrot/storage';
import { loadWorkerConfig } from './config';
import { startWorker } from './worker';

/** An arbitrary, fixed advisory-lock key: one housekeeping round at a time across every worker instance. */
const MAINTENANCE_LOCK = 4_718_221;

/** What monitoring receives for a batch email not sent: the type and the code, as the API's (#204). */
class EmailDeliveryFailed extends Error {
  constructor(template: string, code: string) {
    super(`${template} email not sent (${code})`);
    this.name = 'EmailDeliveryFailed';
  }
}

const config = loadWorkerConfig();
// Error monitoring (ADR-0021): only with a DSN, and without anything personal.
const monitoring = createErrorReporter({
  dsn: config.sentryDsn,
  environment: process.env.NODE_ENV ?? 'development',
  service: 'worker',
});
process.on('unhandledRejection', (reason) => monitoring.report(reason));
const database = connectDatabase(config.databaseUrl, { max: 3 });
const maintenance = createMaintenance({
  store: createMaintenanceRepository(database.db),
  storage: createS3Storage(config.storage),
  clock: { now: () => new Date() },
});

// One sender for every batch, so they share one pace towards Resend's rate limit (#218).
const email = createEmail(config.email);
const failures = createEmailFailureLog(database.db);
// A batch email that failed (after the adapter's own retries): reported to monitoring (when on) and counted as
// an `email.failed` audit event, with only the type and the code, like the API's (#204). The batch goes on.
const onFailure = async (failure: EmailSendFailure) => {
  monitoring.report(new EmailDeliveryFailed(failure.template, failure.code));
  try {
    await failures.record(failure, new Date());
  } catch (error) {
    console.error(
      `could not record the failed ${failure.template} email (${emailErrorCode(error)})`,
    );
  }
};

// Pushes to the phone app (ADR-0040): with the emails below and the trip countdown.
const pushes = createPushRepository(database.db);
const notifier = createNotifier({
  push: createExpoPush(config.expoAccessToken ? { accessToken: config.expoAccessToken } : {}),
  devices: pushes,
});
const countdown = createCountdownNotices({
  store: pushes,
  notifier,
  clock: { now: () => new Date() },
});

const reminders = createTrialReminders({
  store: createNoticeRepository(database.db),
  email,
  clock: { now: () => new Date() },
  appUrl: config.appUrl,
  onFailure,
  notifier,
});

const weekly = createWeeklyReminders({
  store: createWeeklyNoticeRepository(database.db),
  email,
  clock: { now: () => new Date() },
  appUrl: config.appUrl,
  onFailure,
  notifier,
});

const departures = createDepartureReminders({
  store: createDepartureNoticeRepository(database.db),
  email,
  clock: { now: () => new Date() },
  appUrl: config.appUrl,
  onFailure,
});

const worker = startWorker({
  onError: (error) => monitoring.report(error),
  firstDelayMs: 60_000,
  intervalMs: config.intervalMinutes * 60_000,
  async runOnce() {
    const client = await database.pool.connect();
    try {
      const locked = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1) as ok', [
        MAINTENANCE_LOCK,
      ]);
      if (!locked.rows[0]?.ok) return;
      try {
        const report = await maintenance.run();
        // Counts only: never ids, keys or names.
        console.log(
          `maintenance: ${report.unplacedMedia} unplaced uploads, ${report.strayObjects} stray objects, ${report.idempotencyKeys} idempotency records, ${report.unconfirmedInterest} unconfirmed interest-list entries removed`,
        );
        // At the provider's limit or refusal (#218) a batch stops for the round, and the next one is not started:
        // it is the whole account's, so it would fail the same way.
        const stop = (stopped: string | null) => (stopped ? `, stopped: ${stopped}` : '');
        const notices = await reminders.run();
        console.log(
          `trial emails: ${notices.ending} ending soon, ${notices.ended} ended, ${notices.failed} not sent${stop(notices.stopped)}`,
        );
        if (notices.stopped) {
          console.log(`weekly reminders: not started${stop(notices.stopped)}`);
          console.log(`departure reminders: not started${stop(notices.stopped)}`);
        } else {
          const checkins = await weekly.run();
          console.log(
            `weekly reminders: ${checkins.sent} sent, ${checkins.failed} not sent${stop(checkins.stopped)}`,
          );
          if (checkins.stopped) {
            console.log(`departure reminders: not started${stop(checkins.stopped)}`);
          } else {
            const steps = await departures.run();
            console.log(
              `departure reminders: ${steps.sent} sent, ${steps.failed} not sent${stop(steps.stopped)}`,
            );
          }
        }
        // Pushes only: the email provider's limits do not apply.
        const counted = await countdown.run();
        console.log(`trip countdown: ${counted.sent} pushes sent`);
      } finally {
        await client.query('select pg_advisory_unlock($1)', [MAINTENANCE_LOCK]);
      }
    } finally {
      client.release();
    }
  },
});

const shutdown = () => {
  void worker
    .stop()
    .then(() => database.close())
    .then(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
