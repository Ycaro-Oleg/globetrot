import type { LegMode } from './destinations';

/**
 * Connections between pins (business rules, "Trips"; ADR-0041): conceptual lines between two stops, never a route
 * on the ground.
 * - `sequence` is the route itself: each stop to the next, with the way of travel set on that leg. It is derived
 *   from the stops' order and their `legMode`, never stored.
 * - `alternate` is another possible way between two stops (a plan B), drawn dashed.
 * - `custom` is a free link with the person's own label ("day trip", "same hotel"), drawn dotted.
 *
 * None of them changes the order, the nights, the days or the distances of the trip.
 */
export const CONNECTION_KINDS = ['sequence', 'alternate', 'custom'] as const;
export type ConnectionKind = (typeof CONNECTION_KINDS)[number];

/** The kinds a person draws, and the only ones stored. */
export const DRAWN_CONNECTION_KINDS = ['alternate', 'custom'] as const;
export type DrawnConnectionKind = (typeof DRAWN_CONNECTION_KINDS)[number];

/** At most this many drawn connections per trip. */
export const MAX_CONNECTIONS = 100;
/** A connection's label, after trimming. */
export const CONNECTION_LABEL_MAX_LENGTH = 60;

export interface Connection {
  readonly kind: ConnectionKind;
  readonly fromStopId: string;
  readonly toStopId: string;
  /** How they would travel, when the person said so (always the leg's own mode for `sequence`). */
  readonly mode: LegMode | null;
  readonly label: string | null;
}

/** The route's own connections: each stop to the next, with the way of travel set on the leg. */
export function sequenceConnections(
  stops: readonly { readonly id: string; readonly legMode: LegMode | null }[],
): Connection[] {
  return stops.slice(1).map((to, index) => {
    const from = stops[index]!;
    return {
      kind: 'sequence',
      fromStopId: from.id,
      toStopId: to.id,
      mode: from.legMode,
      label: null,
    };
  });
}

/**
 * Whether a connection still joins two different stops of the route. One whose stop left the route goes with it
 * (owner decision, 2026-11-30).
 */
export function joinsRoute(
  connection: Pick<Connection, 'fromStopId' | 'toStopId'>,
  stopIds: ReadonlySet<string>,
): boolean {
  return (
    connection.fromStopId !== connection.toStopId &&
    stopIds.has(connection.fromStopId) &&
    stopIds.has(connection.toStopId)
  );
}

/**
 * What makes two connections the same: their ends, kind, way of travel and label. Two plans B between the same
 * stops, one by train and one by bus, are two connections; the same one twice is refused.
 */
export function connectionKey(
  connection: Pick<Connection, 'kind' | 'fromStopId' | 'toStopId' | 'mode' | 'label'>,
): string {
  return JSON.stringify([
    connection.fromStopId,
    connection.toStopId,
    connection.kind,
    connection.mode,
    connection.label,
  ]);
}
