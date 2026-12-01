import {
  CONNECTION_LABEL_MAX_LENGTH,
  DRAWN_CONNECTION_KINDS,
  connectionKey,
  type DrawnConnectionKind,
  type LegMode,
} from '@globetrot/domain';
import { isLegMode } from './board-route';

export { CONNECTION_LABEL_MAX_LENGTH, DRAWN_CONNECTION_KINDS, type DrawnConnectionKind };

/**
 * A connection the person drew between two stops (ADR-0041): `alternate` is a plan B, `custom` a free link with
 * their own label. Conceptual lines, never a route on the ground; the route's own sequence is the stops' order.
 */
export type BoardConnection = {
  kind: DrawnConnectionKind;
  /** The stops it joins, by the board's stop ids (their place keys). */
  from: string;
  to: string;
  mode: LegMode | null;
  label: string;
};

/** A connection as the API answers it (`GET /v1/trips/{id}/connections`). */
export type ApiConnection = {
  kind: string;
  fromStopId: string;
  toStopId: string;
  mode?: string | null;
  label?: string | null;
};

const isDrawnKind = (value: string): value is DrawnConnectionKind =>
  (DRAWN_CONNECTION_KINDS as readonly string[]).includes(value);

/** The connections the person drew, with the server's stop ids turned into the board's (their place keys). */
export function fromApiConnections(
  connections: readonly ApiConnection[],
  destinations: readonly { id: string; placeKey: string }[],
): BoardConnection[] {
  const keyOf = new Map(destinations.map((stop) => [stop.id, stop.placeKey]));
  return connections.flatMap((connection) => {
    const from = keyOf.get(connection.fromStopId);
    const to = keyOf.get(connection.toStopId);
    if (!isDrawnKind(connection.kind) || !from || !to) return [];
    return [
      {
        kind: connection.kind,
        from,
        to,
        mode: isLegMode(connection.mode) ? connection.mode : null,
        label: connection.label ?? '',
      },
    ];
  });
}

/** The connections whose two stops are on the route now: one whose stop left goes with it. */
export function liveConnections(
  connections: readonly BoardConnection[],
  stops: readonly { id: string }[],
): BoardConnection[] {
  const onRoute = new Set(stops.map((stop) => stop.id));
  return connections.filter(
    (connection) =>
      connection.from !== connection.to &&
      onRoute.has(connection.from) &&
      onRoute.has(connection.to),
  );
}

const cleanLabel = (label: string) => label.trim().slice(0, CONNECTION_LABEL_MAX_LENGTH) || null;

/** The same connection: same stops, kind, way of travel and label (the label as it would be saved). */
export function sameConnection(a: BoardConnection, b: BoardConnection): boolean {
  const key = (connection: BoardConnection) =>
    connectionKey({
      kind: connection.kind,
      fromStopId: connection.from,
      toStopId: connection.to,
      mode: connection.mode,
      label: cleanLabel(connection.label),
    });
  return key(a) === key(b);
}

/** What changes when the connections to save change (the board saves them a moment after the last change). */
export const connectionsBody = (
  connections: readonly BoardConnection[],
  stops: readonly { id: string }[],
) =>
  JSON.stringify(
    liveConnections(connections, stops).map((connection) => [
      connection.from,
      connection.to,
      connection.kind,
      connection.mode,
      cleanLabel(connection.label),
    ]),
  );

/**
 * What the API stores (`PUT /v1/trips/{id}/connections`), with the board's stop ids turned into the server's
 * (`stopIds`: place key → stop id, from the last saved route). Only live connections are sent; a duplicate (the same
 * connection twice) is sent once.
 */
export function toConnectionsPayload(
  connections: readonly BoardConnection[],
  stops: readonly { id: string }[],
  stopIds: ReadonlyMap<string, string>,
) {
  const sent: BoardConnection[] = [];
  for (const connection of liveConnections(connections, stops)) {
    if (!stopIds.has(connection.from) || !stopIds.has(connection.to)) continue;
    if (sent.some((other) => sameConnection(other, connection))) continue;
    sent.push(connection);
  }
  return {
    connections: sent.map((connection) => ({
      fromStopId: stopIds.get(connection.from)!,
      toStopId: stopIds.get(connection.to)!,
      kind: connection.kind,
      mode: connection.mode,
      label: cleanLabel(connection.label),
    })),
  };
}

/**
 * How much each connection's line bows, so several between the same two stops (and the route's own leg, which
 * bows up by 0.2) stay apart: a plan B bows down, a free link bows up past the leg, each further one a bit more.
 */
export function connectionBows(connections: readonly BoardConnection[]): number[] {
  const seen = new Map<string, number>();
  return connections.map((connection) => {
    const pair = [connection.from, connection.to].sort().join('\u0000');
    const index = seen.get(pair) ?? 0;
    seen.set(pair, index + 1);
    // The bow is measured on the line from `from` to `to`; the arc turns it to bow "up" on the map either way.
    return connection.kind === 'alternate' ? -(0.16 + 0.1 * index) : 0.34 + 0.1 * index;
  });
}
