import { uuidV7Time } from '@globetrot/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmailFailureLog } from './email-failure-log';
import { schema } from './index';
import { createTestDatabase, type TestDatabase } from './testing';

const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

describe('email failure log (#218)', () => {
  it('records a failed batch email as the email.failed audit event, with the type and code only', async () => {
    const database = await createTestDatabase();
    databases.push(database);
    const at = new Date(Date.UTC(2026, 10, 29, 15, 0));
    await createEmailFailureLog(database.db).record(
      { template: 'weeklyCheckin', userId: 'u-ana', code: 'RESEND_429' },
      at,
    );
    const rows = await database.db.select().from(schema.auditEvent);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      occurredAt: at,
      actorKind: 'system',
      actorId: 'email',
      action: 'email.failed',
      entityType: 'user',
      entityId: 'u-ana',
      metadata: { template: 'weeklyCheckin', code: 'RESEND_429' },
    });
    expect(uuidV7Time(rows[0]!.id)?.getTime()).toBe(at.getTime());
  });
});
