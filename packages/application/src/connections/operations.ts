import {
  CONNECTION_KINDS,
  connectionKey,
  joinsRoute,
  LEG_MODES,
  sequenceConnections,
  type ConnectionKind,
  type LegMode,
} from '@globetrot/domain';
import { z } from 'zod';
import { ValidationError, type FieldIssue } from '../errors';
import { defineOperation } from '../operation';
import type {
  ConnectionRecord,
  DestinationRecord,
  NewConnection,
  Ports,
  Transaction,
} from '../ports';
import { loadTripFor } from '../trips/operations';
import { tripIdSchema } from '../trips/schemas';
import { connectionListSchema, replaceConnectionsBody, type ConnectionView } from './schemas';

const asLegMode = (value: string | null): LegMode | null =>
  (LEG_MODES as readonly string[]).includes(value ?? '') ? (value as LegMode) : null;
const asKind = (value: string): ConnectionKind =>
  (CONNECTION_KINDS as readonly string[]).includes(value) ? (value as ConnectionKind) : 'custom';

/**
 * The trip's connections as people read them: the route's own sequence (each stop to the next), then the ones the
 * person drew whose two stops are still on the route.
 */
export function connectionsOf(
  stops: readonly DestinationRecord[],
  drawn: readonly ConnectionRecord[],
): ConnectionView[] {
  const onRoute = new Set(stops.map((stop) => stop.id));
  return [
    ...sequenceConnections(
      stops.map((stop) => ({ id: stop.id, legMode: asLegMode(stop.legMode) })),
    ).map((connection) => ({ ...connection, id: null })),
    ...drawn
      .filter((connection) => joinsRoute(connection, onRoute))
      .map((connection) => ({
        id: connection.id,
        kind: asKind(connection.kind),
        fromStopId: connection.fromStopId,
        toStopId: connection.toStopId,
        mode: asLegMode(connection.mode),
        label: connection.label,
      })),
  ];
}

const asNew = (record: ConnectionRecord): NewConnection => ({
  id: record.id,
  fromStopId: record.fromStopId,
  toStopId: record.toStopId,
  kind: record.kind,
  mode: record.mode,
  label: record.label,
  createdAt: record.createdAt,
});

/**
 * Removes the trip's connections whose stop left the route, in the transaction that changed the route, and returns
 * them (Pip's Undo puts them back). A connection goes with its stop (owner decision, 2026-11-30).
 */
export async function pruneConnections(
  tx: Pick<Transaction, 'connections'>,
  tripId: string,
  stops: readonly { readonly id: string }[],
  now: Date,
): Promise<ConnectionRecord[]> {
  const onRoute = new Set(stops.map((stop) => stop.id));
  const current = await tx.connections.listByTrip(tripId);
  const removed = current.filter((connection) => !joinsRoute(connection, onRoute));
  if (removed.length) {
    await tx.connections.replaceForTrip(
      tripId,
      current.filter((connection) => joinsRoute(connection, onRoute)).map(asNew),
      now,
    );
  }
  return removed;
}

/** Puts back connections an undone change had removed, when both of their stops are on the route again. */
export async function restoreConnections(
  tx: Pick<Transaction, 'connections'>,
  tripId: string,
  removed: readonly ConnectionRecord[],
  stops: readonly { readonly id: string }[],
  now: Date,
): Promise<void> {
  const onRoute = new Set(stops.map((stop) => stop.id));
  const current = await tx.connections.listByTrip(tripId);
  const known = new Set(current.map((connection) => connectionKey(viewOf(connection))));
  const back = removed.filter((connection) => {
    const key = connectionKey(viewOf(connection));
    if (known.has(key) || !joinsRoute(connection, onRoute)) return false;
    known.add(key);
    return true;
  });
  if (!back.length) return;
  await tx.connections.replaceForTrip(
    tripId,
    [...current, ...back].map((connection) => ({
      ...asNew(connection),
      // Stored dates come back from JSON as strings: make them dates again.
      createdAt: new Date(connection.createdAt),
    })),
    now,
  );
}

const viewOf = (connection: ConnectionRecord) => ({
  kind: asKind(connection.kind),
  fromStopId: connection.fromStopId,
  toStopId: connection.toStopId,
  mode: asLegMode(connection.mode),
  label: connection.label,
});

/** A trip's connections. Someone else's trip and a missing one are the same "not found". */
export function createListConnections(deps: Pick<Ports, 'trips' | 'destinations' | 'connections'>) {
  return defineOperation({
    name: 'listConnections',
    kind: 'query',
    input: z.object({ tripId: tripIdSchema }),
    output: connectionListSchema,
    async handler(actor, input) {
      const trip = await loadTripFor(deps.trips, actor, input.tripId, 'view');
      const [stops, drawn] = await Promise.all([
        deps.destinations.listByTrip(trip.id),
        deps.connections.listByTrip(trip.id),
      ]);
      return { connections: connectionsOf(stops, drawn) };
    },
  });
}

/**
 * Replaces every connection the person drew on a trip, like the route itself: the board sends its current list, the
 * result is atomic, and sending the same list twice changes nothing. Owner and editors only (ADR-0024).
 */
export function createReplaceConnections(deps: Pick<Ports, 'unitOfWork' | 'clock' | 'ids'>) {
  return defineOperation({
    name: 'replaceConnections',
    kind: 'command',
    input: replaceConnectionsBody.extend({ tripId: tripIdSchema }),
    output: connectionListSchema,
    async handler(actor, input) {
      const now = deps.clock.now();
      return deps.unitOfWork.run(async (tx) => {
        const trip = await loadTripFor(tx.trips, actor, input.tripId, 'edit');
        const [stops, current] = await Promise.all([
          tx.destinations.listByTrip(trip.id),
          tx.connections.listByTrip(trip.id),
        ]);
        const onRoute = new Set(stops.map((stop) => stop.id));
        const issues: FieldIssue[] = [];
        const seen = new Set<string>();
        input.connections.forEach((connection, index) => {
          const at = `connections.${index}`;
          if (!onRoute.has(connection.fromStopId)) {
            issues.push({
              field: `${at}.fromStopId`,
              code: 'unknown_stop',
              message: 'That stop is not on this trip',
            });
          }
          if (!onRoute.has(connection.toStopId)) {
            issues.push({
              field: `${at}.toStopId`,
              code: 'unknown_stop',
              message: 'That stop is not on this trip',
            });
          }
          if (connection.fromStopId === connection.toStopId) {
            issues.push({
              field: `${at}.toStopId`,
              code: 'same_stop',
              message: 'A connection joins two different stops',
            });
          }
          const key = connectionKey(connection);
          if (seen.has(key)) {
            issues.push({
              field: at,
              code: 'duplicate_connection',
              message: 'The same connection is listed twice',
            });
          }
          seen.add(key);
        });
        if (issues.length) throw new ValidationError(issues);

        // A connection that stays the same keeps its id and the day it was drawn.
        const kept = new Map(current.map((record) => [connectionKey(viewOf(record)), record]));
        const next: NewConnection[] = input.connections.map((connection) => {
          const same = kept.get(connectionKey(connection));
          return {
            id: same?.id ?? deps.ids.newId(),
            fromStopId: connection.fromStopId,
            toStopId: connection.toStopId,
            kind: connection.kind,
            mode: connection.mode,
            label: connection.label,
            createdAt: same?.createdAt ?? now,
          };
        });
        const unchanged =
          next.length === current.length &&
          next.every((connection, index) => connection.id === current[index]!.id);
        if (unchanged) return { connections: connectionsOf(stops, current) };

        const stored = await tx.connections.replaceForTrip(trip.id, next, now);
        await tx.audit.record({
          id: deps.ids.newId(),
          occurredAt: now,
          actor,
          action: 'connection.replace',
          entityType: 'trip',
          entityId: trip.id,
          // How many of each kind, never which stops or labels (where someone plans to go is personal).
          metadata: {
            count: stored.length,
            alternate: stored.filter((connection) => connection.kind === 'alternate').length,
            custom: stored.filter((connection) => connection.kind === 'custom').length,
          },
        });
        return { connections: connectionsOf(stops, stored) };
      });
    },
  });
}
