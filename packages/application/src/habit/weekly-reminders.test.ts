import { describe, expect, it } from 'vitest';
import type { EmailSendFailure } from '../email/templates';
import { createFakeEmail } from '../testing';
import { createWeeklyReminders, type WeeklyTarget } from './weekly-reminders';

const target = (patch: Partial<WeeklyTarget> = {}): WeeklyTarget => ({
  userId: 'u-ana',
  email: 'ana@example.com',
  name: 'Ana',
  locale: 'pt-BR',
  timeZone: 'America/Sao_Paulo',
  tripTitle: 'Lisboa',
  ...patch,
});

/** An error like the mailer's: a code only. */
const deliveryError = (code: string) => Object.assign(new Error(`failed (${code})`), { code });

function setup(
  now: string,
  targets: WeeklyTarget[],
  options: {
    readonly failFor?: (to: string) => Error | undefined;
    readonly onFailure?: (failure: EmailSendFailure) => Promise<void> | void;
  } = {},
) {
  const claimed = new Set<string>();
  const email = createFakeEmail();
  const failures: EmailSendFailure[] = [];
  const reminders = createWeeklyReminders({
    store: {
      async due() {
        return targets.filter((t) => !claimed.has(t.userId));
      },
      async claim(userId) {
        if (claimed.has(userId)) return false;
        claimed.add(userId);
        return true;
      },
      async release(userId) {
        claimed.delete(userId);
      },
    },
    email: {
      async send(message) {
        const error = options.failFor?.(message.to);
        if (error) throw error;
        await email.port.send(message);
      },
    },
    clock: { now: () => new Date(now) },
    appUrl: 'https://globetrot.example',
    onFailure:
      options.onFailure ??
      ((failure) => {
        failures.push(failure);
      }),
  });
  return { reminders, email, claimed, failures };
}

// Sunday 29 November 2026, 15:00 UTC: Sunday noon in São Paulo.
const SUNDAY = '2026-11-29T15:00:00.000Z';

describe('the weekly reminder (ADR-0026)', () => {
  it('writes on the person’s Sunday, once, in their language, linking to Today', async () => {
    const { reminders, email } = setup(SUNDAY, [target()]);
    expect(await reminders.run()).toEqual({ sent: 1, failed: 0, stopped: null });
    expect(await reminders.run()).toEqual({ sent: 0, failed: 0, stopped: null });
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({ template: 'weeklyCheckin', locale: 'pt-BR' });
    expect(email.sent[0]?.data.url).toBe('https://globetrot.example/app/today');
  });

  it('waits until it is Sunday where the person is, and tries again when sending failed', async () => {
    // Saturday 23:30 in São Paulo is already Sunday in UTC.
    const early = setup('2026-11-29T02:30:00.000Z', [target()]);
    expect(await early.reminders.run()).toEqual({ sent: 0, failed: 0, stopped: null });
    const failing = setup(SUNDAY, [target()], { failFor: () => new Error('smtp down') });
    expect(await failing.reminders.run()).toEqual({ sent: 0, failed: 1, stopped: null });
    expect(failing.claimed.size).toBe(0);
  });
});

describe('a failed reminder in a batch (#218)', () => {
  const three = [
    target({ userId: 'u-ana', email: 'ana@example.com' }),
    target({ userId: 'u-bia', email: 'bia@example.com' }),
    target({ userId: 'u-caio', email: 'caio@example.com' }),
  ];

  it('is handed on with its code only, and the batch goes on', async () => {
    const run = setup(SUNDAY, three, {
      failFor: (to) => (to.startsWith('bia@') ? deliveryError('RESEND_503') : undefined),
    });
    expect(await run.reminders.run()).toEqual({ sent: 2, failed: 1, stopped: null });
    expect(run.email.sent.map((m) => m.to)).toEqual(['ana@example.com', 'caio@example.com']);
    expect(run.failures).toEqual([
      { template: 'weeklyCheckin', userId: 'u-bia', code: 'RESEND_503' },
    ]);
    // Only the failed claim is given back: the next round retries Bia, and nobody gets it twice.
    expect([...run.claimed].sort()).toEqual(['u-ana', 'u-caio']);
    expect(await run.reminders.run()).toEqual({ sent: 0, failed: 1, stopped: null });
    expect(run.email.sent).toHaveLength(2);
  });

  it('never passes free text on as a code', async () => {
    const run = setup(SUNDAY, [target()], {
      failFor: () => new Error('550 rejected ana@example.com'),
    });
    await run.reminders.run();
    expect(run.failures[0]?.code).toBe('unknown error');
  });

  it('goes on when recording the failure fails too', async () => {
    const run = setup(SUNDAY, three, {
      failFor: (to) => (to.startsWith('ana@') ? deliveryError('RESEND_500') : undefined),
      onFailure: () => Promise.reject(new Error('database down')),
    });
    expect(await run.reminders.run()).toEqual({ sent: 2, failed: 1, stopped: null });
  });

  it('stops the batch at the provider’s limit: nobody after is tried or claimed, reported once', async () => {
    const tried: string[] = [];
    const run = setup(SUNDAY, three, {
      failFor: (to) => {
        tried.push(to);
        return to.startsWith('bia@') ? deliveryError('RESEND_429') : undefined;
      },
    });
    expect(await run.reminders.run()).toEqual({ sent: 1, failed: 1, stopped: 'provider limit' });
    expect(tried).toEqual(['ana@example.com', 'bia@example.com']);
    expect(run.failures).toEqual([
      { template: 'weeklyCheckin', userId: 'u-bia', code: 'RESEND_429' },
    ]);
    // Ana's claim stays; Bia's is given back; Caio was never claimed.
    expect([...run.claimed]).toEqual(['u-ana']);
  });

  it('stops the batch when the provider refuses the account (403: a sending domain no longer verified)', async () => {
    const tried: string[] = [];
    const run = setup(SUNDAY, three, {
      failFor: (to) => {
        tried.push(to);
        return deliveryError('RESEND_403');
      },
    });
    expect(await run.reminders.run()).toEqual({ sent: 0, failed: 1, stopped: 'provider refused' });
    expect(tried).toEqual(['ana@example.com']);
    expect(run.failures).toEqual([
      { template: 'weeklyCheckin', userId: 'u-ana', code: 'RESEND_403' },
    ]);
    expect(run.claimed.size).toBe(0);
  });
});

describe('weekly reminder push (ADR-0040)', () => {
  it('goes to the phone after the email, in the account language', async () => {
    const pushed: { userIds: readonly string[]; kind: string }[] = [];
    const reminders = createWeeklyReminders({
      store: {
        due: async () => [target()],
        claim: async () => true,
        release: async () => {},
      },
      email: { send: async () => {} },
      clock: { now: () => new Date('2026-11-29T15:00:00Z') },
      appUrl: 'https://globetrot.example',
      notifier: {
        async notify(userIds, notice) {
          pushed.push({ userIds, kind: notice.kind });
          return 1;
        },
      },
    });
    expect((await reminders.run()).sent).toBe(1);
    expect(pushed).toEqual([{ userIds: ['u-ana'], kind: 'weekly' }]);
  });
});
