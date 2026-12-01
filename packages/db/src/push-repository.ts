import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from './client';
import { pushNotice, pushToken, trip, user, userPreference } from './schema';

/** PostgreSQL adapter for the push devices and the once-only pushes (packages/application, ADR-0040). */
export function createPushRepository(db: Database) {
  return {
    async devicesOf(userIds: readonly string[], topic?: 'trip') {
      if (userIds.length === 0) return [];
      return db
        .select({
          userId: pushToken.userId,
          token: pushToken.token,
          locale: sql<string>`coalesce(${userPreference.locale}, 'en')`,
        })
        .from(pushToken)
        .leftJoin(userPreference, eq(userPreference.userId, pushToken.userId))
        .where(
          and(
            inArray(pushToken.userId, [...userIds]),
            topic === 'trip' ? sql`coalesce(${userPreference.tripNotifications}, true)` : undefined,
          ),
        );
    },
    async forget(tokens: readonly string[]) {
      if (tokens.length === 0) return;
      await db.delete(pushToken).where(inArray(pushToken.token, [...tokens]));
    },
    /** Owners of active trips starting in the next 31 days (from `today`), trip notifications on, with a device. */
    async due(today: string, limit: number) {
      return db
        .select({
          userId: trip.ownerId,
          tripId: trip.id,
          tripTitle: trip.title,
          startDate: sql<string>`${trip.startDate}`,
          timeZone: userPreference.timeZone,
        })
        .from(trip)
        .innerJoin(user, eq(user.id, trip.ownerId))
        .leftJoin(userPreference, eq(userPreference.userId, trip.ownerId))
        .where(
          and(
            eq(trip.status, 'active'),
            sql`${trip.startDate} between (${today}::date - 1) and (${today}::date + 31)`,
            sql`coalesce(${userPreference.tripNotifications}, true)`,
            sql`exists (select 1 from ${pushToken} where ${pushToken.userId} = ${trip.ownerId})`,
          ),
        )
        .limit(limit);
    },
    async claim(userId: string, ref: string, kind: string, at: Date): Promise<boolean> {
      const rows = await db
        .insert(pushNotice)
        .values({ userId, ref, kind, sentAt: at })
        .onConflictDoNothing()
        .returning({ userId: pushNotice.userId });
      return rows.length > 0;
    },
  };
}

export type PushRepository = ReturnType<typeof createPushRepository>;
