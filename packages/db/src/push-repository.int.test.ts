// The push queries against a real PostgreSQL (ADR-0040): devices with their language and the trip setting, the
// countdown window, and the once-only claim.
import { afterEach, describe, expect, it } from 'vitest';
import { schema } from './index';
import { createPushRepository } from './push-repository';
import { createTestDatabase, type TestDatabase } from './testing';

const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

describe('push repository', () => {
  it('lists devices, honours trip notifications, finds trips about to start and claims each push once', async () => {
    const database = await createTestDatabase();
    databases.push(database);
    const { db } = database;
    for (const id of ['u-ana', 'u-leo']) {
      await db
        .insert(schema.user)
        .values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
    }
    await db.insert(schema.userPreference).values([
      { userId: 'u-ana', locale: 'pt-BR' },
      { userId: 'u-leo', locale: 'en', tripNotifications: false },
    ]);
    await db.insert(schema.pushToken).values([
      { token: 'ExponentPushToken[ana-device-01]', userId: 'u-ana', platform: 'android' },
      { token: 'ExponentPushToken[leo-device-01]', userId: 'u-leo', platform: 'ios' },
    ]);
    await db.insert(schema.trip).values([
      {
        id: '0190a000-0000-7000-8000-000000000001',
        ownerId: 'u-ana',
        title: 'Japão',
        startDate: '2026-12-08',
        currency: 'USD',
      },
      {
        id: '0190a000-0000-7000-8000-000000000002',
        ownerId: 'u-ana',
        title: 'Longe',
        startDate: '2027-06-01',
        currency: 'USD',
      },
      {
        id: '0190a000-0000-7000-8000-000000000003',
        ownerId: 'u-leo',
        title: 'Chile',
        startDate: '2026-12-08',
        currency: 'USD',
      },
    ]);
    const pushes = createPushRepository(db);

    const all = await pushes.devicesOf(['u-ana', 'u-leo']);
    expect(all.map((d) => [d.userId, d.locale]).sort()).toEqual([
      ['u-ana', 'pt-BR'],
      ['u-leo', 'en'],
    ]);
    expect((await pushes.devicesOf(['u-ana', 'u-leo'], 'trip')).map((d) => d.userId)).toEqual([
      'u-ana',
    ]);

    const due = await pushes.due('2026-12-01', 100);
    expect(due).toEqual([
      expect.objectContaining({ userId: 'u-ana', tripTitle: 'Japão', startDate: '2026-12-08' }),
    ]);

    const at = new Date('2026-12-01T12:00:00Z');
    expect(await pushes.claim('u-ana', due[0]!.tripId, 'countdown-7', at)).toBe(true);
    expect(await pushes.claim('u-ana', due[0]!.tripId, 'countdown-7', at)).toBe(false);

    await pushes.forget(['ExponentPushToken[ana-device-01]']);
    expect(await pushes.devicesOf(['u-ana'])).toEqual([]);
  });
});
