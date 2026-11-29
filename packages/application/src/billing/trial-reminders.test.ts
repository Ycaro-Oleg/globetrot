import { describe, expect, it } from 'vitest';
import type { EmailMessage, EmailSendFailure } from '../email/templates';
import {
  createTrialReminders,
  type TrialNoticeKind,
  type TrialNoticeStore,
  type TrialNoticeTarget,
} from './trial-reminders';

const NOW = new Date('2026-11-14T12:00:00.000Z');
const DAY = 86_400_000;
const person = (id: string, daysAgo: number, locale = 'en'): TrialNoticeTarget => ({
  userId: id,
  email: `${id}@example.com`,
  name: id,
  locale,
  signedUpAt: new Date(NOW.getTime() - daysAgo * DAY),
});

/** Applies the range like the SQL does, and remembers claims. */
function store(people: TrialNoticeTarget[]) {
  const sent = new Set<string>();
  const ranges: Record<string, { after: Date; upTo: Date }> = {};
  const port: TrialNoticeStore = {
    async due(kind, range) {
      ranges[kind] = range;
      return people.filter(
        (p) =>
          p.signedUpAt > range.after &&
          p.signedUpAt <= range.upTo &&
          !sent.has(`${p.userId}:${kind}`),
      );
    },
    async claim(userId: string, kind: TrialNoticeKind) {
      const key = `${userId}:${kind}`;
      if (sent.has(key)) return false;
      sent.add(key);
      return true;
    },
    async release(userId, kind) {
      sent.delete(`${userId}:${kind}`);
    },
  };
  return { port, sent, ranges };
}

function setup(people: TrialNoticeTarget[], failFor: string | null = null, code = 'RESEND_503') {
  const s = store(people);
  const outbox: EmailMessage[] = [];
  const failures: EmailSendFailure[] = [];
  const tried: string[] = [];
  const reminders = createTrialReminders({
    store: s.port,
    clock: { now: () => NOW },
    appUrl: 'https://globetrot.example',
    email: {
      async send(message) {
        tried.push(message.to);
        if (message.to.startsWith(failFor ?? '\u0000'))
          throw Object.assign(new Error(`failed (${code})`), { code });
        outbox.push(message);
      },
    },
    onFailure(failure) {
      failures.push(failure);
    },
  });
  return { ...s, outbox, failures, tried, reminders };
}

describe('trial reminders', () => {
  it('writes two days before the end and once after it, in the person’s language, with the plans link', async () => {
    const { reminders, outbox } = setup([
      person('fresh', 2),
      person('soon', 5.5, 'pt-BR'),
      person('over', 7.5),
      person('old', 12),
    ]);
    expect(await reminders.run()).toEqual({ ending: 1, ended: 1, failed: 0, stopped: null });
    expect(outbox.map((m) => [m.to, m.template, m.locale])).toEqual([
      ['soon@example.com', 'trialEnding', 'pt-BR'],
      ['over@example.com', 'trialEnded', 'en'],
    ]);
    expect(outbox[0]!.data).toEqual({
      url: 'https://globetrot.example/app/plan',
      name: 'soon',
      expiresInHours: 36,
      // Prices in reais only for someone who chose reais, never from the language.
      priceCurrency: 'USD',
    });
  });

  it('sends each email once, and tries again later when sending failed', async () => {
    const { reminders, outbox } = setup([person('soon', 6)], 'soon');
    expect(await reminders.run()).toEqual({ ending: 0, ended: 0, failed: 1, stopped: null });
    const again = setup([person('soon', 6)]);
    await again.reminders.run();
    await again.reminders.run();
    expect(again.outbox).toHaveLength(1);
    expect(outbox).toHaveLength(0);
  });

  it('hands a failure on with its code only and goes on with the batch (#218)', async () => {
    const { reminders, outbox, failures, sent } = setup(
      [person('busy', 6), person('soon', 6), person('over', 7.5)],
      'busy',
    );
    expect(await reminders.run()).toEqual({ ending: 1, ended: 1, failed: 1, stopped: null });
    expect(outbox.map((m) => m.to)).toEqual(['soon@example.com', 'over@example.com']);
    expect(failures).toEqual([{ template: 'trialEnding', userId: 'busy', code: 'RESEND_503' }]);
    // The failed claim is given back for the next round; the sent ones stay claimed.
    expect([...sent].sort()).toEqual(['over:trial-ended', 'soon:trial-ending']);
  });

  it('stops the round at the provider’s limit: nobody after is tried or claimed, reported once (#218)', async () => {
    const { reminders, outbox, failures, sent, tried } = setup(
      [person('first', 6), person('busy', 6), person('later', 6), person('over', 7.5)],
      'busy',
      'RESEND_429',
    );
    expect(await reminders.run()).toEqual({
      ending: 1,
      ended: 0,
      failed: 1,
      stopped: 'provider limit',
    });
    // `later` and the trial-ended batch (`over`) wait for the next round.
    expect(tried).toEqual(['first@example.com', 'busy@example.com']);
    expect(outbox.map((m) => m.to)).toEqual(['first@example.com']);
    expect(failures).toEqual([{ template: 'trialEnding', userId: 'busy', code: 'RESEND_429' }]);
    expect([...sent]).toEqual(['first:trial-ending']);
  });

  it('stops the round when the provider refuses the key (401), before the trial-ended batch (#218)', async () => {
    const { reminders, failures, sent, tried } = setup(
      [person('busy', 6), person('later', 6), person('over', 7.5)],
      'busy',
      'RESEND_401',
    );
    expect(await reminders.run()).toEqual({
      ending: 0,
      ended: 0,
      failed: 1,
      stopped: 'provider refused',
    });
    expect(tried).toEqual(['busy@example.com']);
    expect(failures).toEqual([{ template: 'trialEnding', userId: 'busy', code: 'RESEND_401' }]);
    expect(sent.size).toBe(0);
  });

  it('falls back to English for a language it does not know', async () => {
    const { reminders, outbox } = setup([person('x', 6, 'xx')]);
    await reminders.run();
    expect(outbox[0]!.locale).toBe('en');
  });

  it('passes the person’s latest trip to the email, and leaves it out without one', async () => {
    const { reminders, outbox } = setup([
      { ...person('trip', 6), tripTitle: 'Japan in two weeks' },
      { ...person('none', 6), tripTitle: null },
    ]);
    await reminders.run();
    expect(outbox.find((m) => m.to.startsWith('trip'))!.data.tripTitle).toBe('Japan in two weeks');
    expect(outbox.find((m) => m.to.startsWith('none'))!.data).not.toHaveProperty('tripTitle');
  });
});
