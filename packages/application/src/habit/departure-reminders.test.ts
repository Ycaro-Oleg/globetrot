import { describe, expect, it } from 'vitest';
import type { EmailSendFailure } from '../email/templates';
import { createFakeEmail } from '../testing';
import { createDepartureReminders, type DepartureTarget } from './departure-reminders';

const target = (patch: Partial<DepartureTarget> = {}): DepartureTarget => ({
  tripId: 't-1',
  tripTitle: 'São Paulo',
  tripCurrency: 'BRL',
  startDate: '2027-03-01',
  userId: 'u-ana',
  email: 'ana@example.com',
  name: 'Ana',
  locale: 'pt-BR',
  timeZone: 'America/Sao_Paulo',
  homeCountry: 'BR',
  countryCodes: ['BR'],
  done: [],
  sent: [],
  ...patch,
});

function setup(
  now: string,
  targets: DepartureTarget[],
  failFor: (to: string) => Error | undefined = () => undefined,
) {
  const claimed = new Map<string, Set<string>>();
  const email = createFakeEmail();
  const failures: EmailSendFailure[] = [];
  const clock = { at: now };
  const reminders = createDepartureReminders({
    store: {
      async page(after, _now, limit) {
        const from = after === null ? 0 : targets.findIndex((t) => t.tripId === after) + 1;
        return targets
          .slice(from, from + limit)
          .map((t) => ({ ...t, sent: [...t.sent, ...(claimed.get(t.tripId) ?? [])] }));
      },
      async claim(tripId, steps) {
        const had = claimed.get(tripId) ?? new Set<string>();
        const fresh = steps.filter((step) => !had.has(step));
        claimed.set(tripId, new Set([...had, ...fresh]));
        return fresh;
      },
      async release(tripId, steps) {
        for (const step of steps) claimed.get(tripId)?.delete(step);
      },
    },
    email: {
      async send(message) {
        const error = failFor(message.to);
        if (error) throw error;
        await email.port.send(message);
      },
    },
    clock: { now: () => new Date(clock.at) },
    appUrl: 'https://globetrot.example',
    onFailure: (failure) => {
      failures.push(failure);
    },
  });
  return { reminders, email, failures, clock };
}

// 1 March 2027 less 60 days is 31 December 2026: the flight (75) and the stay (60) are due, the transfer (14) is not.
const NEW_YEAR = '2027-01-01T15:00:00.000Z';

describe('the emails of the plan until departure (ADR-0044)', () => {
  it('writes once about the steps due, in the person’s language, linking to that trip’s plan', async () => {
    const { reminders, email } = setup(NEW_YEAR, [target()]);
    expect(await reminders.run()).toEqual({ sent: 1, failed: 0, stopped: null });
    expect(await reminders.run()).toEqual({ sent: 0, failed: 0, stopped: null });
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({
      template: 'departureSteps',
      locale: 'pt-BR',
      data: {
        steps: ['flights', 'stays'],
        tripTitle: 'São Paulo',
        url: 'https://globetrot.example/app/trips/t-1/departure',
      },
    });
  });

  it('skips the steps done, and writes again only when another one is due', async () => {
    const { reminders, email, clock } = setup(NEW_YEAR, [target({ done: ['flights'] })]);
    await reminders.run();
    expect(email.sent[0]?.data.steps).toEqual(['stays']);
    clock.at = '2027-02-16T15:00:00.000Z';
    await reminders.run();
    expect(email.sent[1]?.data.steps).toEqual(['transfers']);
  });

  it('adds the steps for leaving the country only when the trip does', async () => {
    const { reminders, email } = setup(NEW_YEAR, [target({ countryCodes: ['PT'] })]);
    await reminders.run();
    expect(email.sent[0]?.data.steps).toEqual([
      'passport',
      'entryRules',
      'flights',
      'stays',
      'vaccines',
    ]);
  });

  it('writes nothing with everything due done, before the first step or once the trip begins', async () => {
    const { reminders, email } = setup(NEW_YEAR, [
      target({ done: ['flights', 'stays'] }),
      target({ tripId: 't-2', startDate: '2027-12-01' }),
      target({ tripId: 't-3', startDate: '2027-01-01' }),
    ]);
    expect(await reminders.run()).toEqual({ sent: 0, failed: 0, stopped: null });
    expect(email.sent).toHaveLength(0);
  });

  it('gives the steps back when sending failed and goes on with the next trip', async () => {
    const bad = new Set(['ana@example.com']);
    const { reminders, email, failures } = setup(
      NEW_YEAR,
      [target(), target({ tripId: 't-2', email: 'leo@example.com' })],
      (to) => (bad.has(to) ? new Error('smtp down') : undefined),
    );
    expect(await reminders.run()).toEqual({ sent: 1, failed: 1, stopped: null });
    expect(failures).toEqual([
      { template: 'departureSteps', userId: 'u-ana', code: 'unknown error' },
    ]);
    bad.clear();
    expect(await reminders.run()).toEqual({ sent: 1, failed: 0, stopped: null });
    expect(email.sent.map((message) => message.to)).toEqual(['leo@example.com', 'ana@example.com']);
  });

  it('stops the round at the provider’s limit', async () => {
    const { reminders } = setup(NEW_YEAR, [target(), target({ tripId: 't-2' })], () =>
      Object.assign(new Error('limit'), { code: 'RESEND_429' }),
    );
    expect(await reminders.run()).toEqual({ sent: 0, failed: 1, stopped: 'provider limit' });
  });

  it('reads every page of trips', async () => {
    const many = Array.from({ length: 201 }, (_, index) => target({ tripId: `t-${index}` }));
    const { reminders } = setup(NEW_YEAR, many);
    expect((await reminders.run()).sent).toBe(201);
  });
});
