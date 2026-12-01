import { describe, expect, it } from 'vitest';
import { createApplication, type Actor, type UserRecord } from '../index';
import { createFakePorts } from '../testing';
import { createCountdownNotices, daysBetween } from './countdown';
import { createNotifier, type PushDevice, type PushMessage } from './notifier';

function fakePush(devices: PushDevice[], gone: string[] = []) {
  const sent: PushMessage[] = [];
  const forgotten: string[] = [];
  const asked: { userIds: readonly string[]; topic?: string }[] = [];
  const notifier = createNotifier({
    push: {
      async send(messages) {
        sent.push(...messages);
        return { invalidTokens: messages.map((m) => m.to).filter((t) => gone.includes(t)) };
      },
    },
    devices: {
      async devicesOf(userIds, topic) {
        asked.push({ userIds, ...(topic ? { topic } : {}) });
        return devices.filter((d) => userIds.includes(d.userId));
      },
      async forget(tokens) {
        forgotten.push(...tokens);
      },
    },
  });
  return { notifier, sent, forgotten, asked };
}

describe('notifier', () => {
  it('writes each push in the language of the account and forgets tokens that are gone', async () => {
    const { notifier, sent, forgotten } = fakePush(
      [
        { userId: 'u-ana', token: 'tok-ana', locale: 'pt-BR' },
        { userId: 'u-ana', token: 'tok-old', locale: 'pt-BR' },
        { userId: 'u-leo', token: 'tok-leo', locale: 'en' },
      ],
      ['tok-old'],
    );
    const count = await notifier.notify(['u-ana', 'u-leo'], {
      kind: 'memberJoined',
      values: { trip: 'Japão' },
      path: '/trips',
    });
    expect(count).toBe(2);
    expect(sent.find((m) => m.to === 'tok-ana')?.title).toBe('Alguém entrou em Japão');
    expect(sent.find((m) => m.to === 'tok-leo')?.title).toBe('Someone joined Japão');
    expect(sent[0]?.data).toEqual({ path: '/trips' });
    expect(forgotten).toEqual(['tok-old']);
  });

  it('never throws when the push service fails', async () => {
    const notifier = createNotifier({
      push: {
        async send() {
          throw Object.assign(new Error('down'), { code: 'EXPO_503' });
        },
      },
      devices: {
        devicesOf: async () => [{ userId: 'u', token: 't', locale: 'en' }],
        forget: async () => {},
      },
    });
    await expect(
      notifier.notify(['u'], { kind: 'weekly', values: { trip: 'X' }, path: '/' }),
    ).resolves.toBe(0);
  });
});

describe('countdown', () => {
  it('counts whole days', () => {
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(30);
    expect(daysBetween('2026-12-01', '2026-12-02')).toBe(1);
  });

  it('pushes 30, 7 and 1 day before, in the person time zone, once each', async () => {
    const { notifier, sent } = fakePush([{ userId: 'u-ana', token: 't', locale: 'en' }]);
    const claimed = new Set<string>();
    const targets = [
      {
        userId: 'u-ana',
        tripId: 't1',
        tripTitle: 'Japan',
        startDate: '2026-12-08',
        timeZone: 'America/Sao_Paulo',
      },
      {
        userId: 'u-ana',
        tripId: 't2',
        tripTitle: 'Chile',
        startDate: '2026-12-10',
        timeZone: null,
      },
    ];
    const job = createCountdownNotices({
      notifier,
      clock: { now: () => new Date('2026-12-01T12:00:00Z') },
      store: {
        due: async () => targets,
        claim: async (userId, ref, kind) => {
          const key = `${userId}/${ref}/${kind}`;
          if (claimed.has(key)) return false;
          claimed.add(key);
          return true;
        },
      },
    });
    expect(await job.run()).toEqual({ sent: 1 });
    expect(sent[0]?.title).toBe('7 days to Japan');
    expect(await job.run()).toEqual({ sent: 0 });
  });
});

describe('someone joins a trip', () => {
  const owner: UserRecord = {
    id: 'u-ana',
    email: 'ana@example.com',
    name: 'Ana',
    emailVerified: true,
  };
  const guest: UserRecord = {
    id: 'u-leo',
    email: 'leo@example.com',
    name: 'Leo',
    emailVerified: true,
  };
  const as = (who: UserRecord): Actor => ({ kind: 'user', userId: who.id });

  it('tells the owner, only for trip notifications', async () => {
    const push = fakePush([{ userId: owner.id, token: 'tok-ana', locale: 'en' }]);
    const fake = createFakePorts({ users: [owner, guest] });
    const app = createApplication({ ...fake.ports, notifier: push.notifier });
    const trip = await app.createTrip.execute(as(owner), { title: 'Japan', startDate: null });
    const { token } = await app.createInvite.execute(as(owner), {
      tripId: trip.id,
      role: 'editor',
    });
    await app.acceptInvite.execute(as(guest), { token });
    expect(push.asked).toEqual([{ userIds: [owner.id], topic: 'trip' }]);
    expect(push.sent[0]?.title).toBe('Someone joined Japan');
    // Opening the same invite again changes nothing and sends nothing.
    await app.acceptInvite.execute(as(guest), { token });
    expect(push.sent).toHaveLength(1);
  });
});
