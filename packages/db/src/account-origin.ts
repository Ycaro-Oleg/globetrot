import type { Database } from './client';
import { accountOrigin } from './schema';

/** The fields of a visit's origin, already validated (the same rules as an interest-list entry's). */
export interface VisitOrigin {
  readonly utm_source?: string | undefined;
  readonly utm_medium?: string | undefined;
  readonly utm_campaign?: string | undefined;
  readonly referrer_domain?: string | undefined;
  readonly landing_path?: string | undefined;
}

/**
 * Where an account's first visit came from (#202): written once, at sign-up, and never changed. Removed with the
 * account (cascade) and exported with it.
 */
export function createAccountOriginRepository(executor: Pick<Database, 'insert'>) {
  return {
    /** Stores the origin unless it is empty or the account already has one. */
    async record(userId: string, origin: VisitOrigin, at: Date): Promise<void> {
      const row = {
        utmSource: origin.utm_source ?? null,
        utmMedium: origin.utm_medium ?? null,
        utmCampaign: origin.utm_campaign ?? null,
        referrerDomain: origin.referrer_domain?.toLowerCase() ?? null,
        landingPath: origin.landing_path ?? null,
      };
      if (Object.values(row).every((value) => value === null)) return;
      await executor
        .insert(accountOrigin)
        .values({ userId, ...row, createdAt: at })
        .onConflictDoNothing({ target: accountOrigin.userId });
    },
  };
}
