import { asc, eq } from 'drizzle-orm';
import type { Database } from './client';
import { pinConnection } from './schema';

/** PostgreSQL adapter for the connections a person draws between a trip's stops (packages/application/src/ports.ts). */

type Executor = Pick<Database, 'select' | 'insert' | 'delete'>;

export interface ConnectionRow {
  readonly id: string;
  readonly tripId: string;
  readonly fromStopId: string;
  readonly toStopId: string;
  readonly kind: string;
  readonly mode: string | null;
  readonly label: string | null;
  readonly position: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface NewConnectionRow {
  readonly id: string;
  readonly fromStopId: string;
  readonly toStopId: string;
  readonly kind: string;
  readonly mode: string | null;
  readonly label: string | null;
  readonly createdAt: Date;
}

const columns = {
  id: pinConnection.id,
  tripId: pinConnection.tripId,
  fromStopId: pinConnection.fromDestinationId,
  toStopId: pinConnection.toDestinationId,
  kind: pinConnection.kind,
  mode: pinConnection.mode,
  label: pinConnection.label,
  position: pinConnection.position,
  createdAt: pinConnection.createdAt,
  updatedAt: pinConnection.updatedAt,
};

/** A trip's connections, in order. Replaced as a whole inside one transaction, like the route. */
export function createConnectionRepository(executor: Executor) {
  const list = async (tripId: string): Promise<ConnectionRow[]> =>
    executor
      .select(columns)
      .from(pinConnection)
      .where(eq(pinConnection.tripId, tripId))
      .orderBy(asc(pinConnection.position), asc(pinConnection.id));
  return {
    listByTrip: list,

    /** Deletes the trip's connections and writes `items` in order (position = index). Returns what is stored. */
    async replaceForTrip(
      tripId: string,
      items: readonly NewConnectionRow[],
      now: Date,
    ): Promise<ConnectionRow[]> {
      await executor.delete(pinConnection).where(eq(pinConnection.tripId, tripId));
      if (items.length === 0) return [];
      await executor.insert(pinConnection).values(
        items.map((item, position) => ({
          id: item.id,
          tripId,
          fromDestinationId: item.fromStopId,
          toDestinationId: item.toStopId,
          kind: item.kind,
          mode: item.mode,
          label: item.label,
          position,
          createdAt: item.createdAt,
          updatedAt: now,
        })),
      );
      return list(tripId);
    },
  };
}

export type ConnectionRepository = ReturnType<typeof createConnectionRepository>;
