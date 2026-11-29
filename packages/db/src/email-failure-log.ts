import { uuidV7 } from '@globetrot/domain';
import type { Database } from './client';
import { createAuditLog } from './repositories';

/**
 * Counts a batch email the worker could not send (#218) as the same `email.failed` audit event the API writes for
 * confirmation and reset emails (#204): actor kind `system`, metadata `template` and `code` only. No address, name
 * or link can be in it.
 */
export function createEmailFailureLog(db: Database) {
  const audit = createAuditLog(db);
  return {
    async record(
      failure: { readonly template: string; readonly userId: string; readonly code: string },
      at: Date,
    ): Promise<void> {
      await audit.record({
        id: uuidV7(at.getTime(), crypto.getRandomValues(new Uint8Array(10))),
        occurredAt: at,
        actor: { kind: 'system', userId: 'email' },
        action: 'email.failed',
        entityType: 'user',
        entityId: failure.userId,
        metadata: { template: failure.template, code: failure.code },
      });
    },
  };
}

export type EmailFailureLog = ReturnType<typeof createEmailFailureLog>;
