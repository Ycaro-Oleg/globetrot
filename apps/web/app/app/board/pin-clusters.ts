/**
 * Pins that would sit on top of each other (the map far out, several stops in one region) read as one marker with
 * their count; a click on it zooms in until they part, or fans them out when they share a spot. Pure functions over
 * screen positions, so they are easy to test; the map canvas projects the stops and draws the result.
 */

export type ScreenPin = { readonly id: string; readonly x: number; readonly y: number };
export type PinCluster = {
  readonly ids: readonly string[];
  readonly x: number;
  readonly y: number;
};

/** Pins closer than this side by side (between their points, in px) overlap: a pin is 34 px wide. */
export const CLUSTER_RADIUS_PX = 32;
/** One above the other they overlap further apart: a pin is 41 px tall, and its name sits beside its head. */
export const CLUSTER_RADIUS_Y_PX = 44;
/** A click on a cluster never zooms past this (a neighbourhood); closer pins than that fan out instead. */
export const CLUSTER_MAX_ZOOM = 14;
/** Zooming in by less than this would not part the pins: they fan out instead. */
const MIN_USEFUL_ZOOM_GAIN = 0.5;
/** A fanned pin's point stays this far from the cluster's point at least. */
const SPREAD_MIN_RADIUS_PX = 52;

/**
 * Groups pins that would overlap: closer than `radiusX` side by side or `radiusY` one above the other (an
 * ellipse, since a pin is taller than wide). The closest pair (or pair of groups, by their centres) merges first,
 * until no two overlap. A group keeps its pins in route order and sits at their average point. Pins far from
 * every other stay alone (a group of one).
 */
export function clusterPins(
  pins: readonly ScreenPin[],
  radiusX = CLUSTER_RADIUS_PX,
  radiusY = CLUSTER_RADIUS_Y_PX,
): PinCluster[] {
  const order = new Map(pins.map((pin, index) => [pin.id, index]));
  const groups = pins.map((pin) => ({ ids: [pin.id], x: pin.x, y: pin.y }));
  for (;;) {
    let best: { i: number; j: number; distance: number } | null = null;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        // 1 on the ellipse's edge: under 1 the two pins overlap.
        const distance = Math.hypot(
          (groups[i]!.x - groups[j]!.x) / radiusX,
          (groups[i]!.y - groups[j]!.y) / radiusY,
        );
        if (distance < 1 && (!best || distance < best.distance)) best = { i, j, distance };
      }
    }
    if (!best) break;
    const a = groups[best.i]!;
    const b = groups[best.j]!;
    const total = a.ids.length + b.ids.length;
    groups[best.i] = {
      ids: [...a.ids, ...b.ids].sort((p, q) => order.get(p)! - order.get(q)!),
      x: (a.x * a.ids.length + b.x * b.ids.length) / total,
      y: (a.y * a.ids.length + b.y * b.ids.length) / total,
    };
    groups.splice(best.j, 1);
  }
  return groups.sort((p, q) => order.get(p.ids[0]!)! - order.get(q.ids[0]!)!);
}

/**
 * How many zoom levels a click on a cluster should add so its pins fit the room left for the map (`width` ×
 * `height`, panels already taken off), at most up to `maxZoom`. Zero means zooming cannot part them: they share a
 * spot, or the map is already as close as a cluster click goes, so they fan out instead.
 */
export function clusterZoomGain(
  points: readonly { readonly x: number; readonly y: number }[],
  room: { readonly width: number; readonly height: number },
  zoom: number,
  maxZoom = CLUSTER_MAX_ZOOM,
): number {
  if (points.length < 2) return 0;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  // Points less than a pixel apart share a spot: no zoom parts them.
  if (Math.max(spanX, spanY) < 1) return 0;
  const fitX = spanX > 0 ? room.width / spanX : Infinity;
  const fitY = spanY > 0 ? room.height / spanY : Infinity;
  const gain = Math.min(Math.log2(Math.min(fitX, fitY)), maxZoom - zoom);
  return gain >= MIN_USEFUL_ZOOM_GAIN ? gain : 0;
}

/**
 * Where each pin of a fanned-out cluster goes, in px from the cluster's point: evenly round a circle, the first at
 * the top, the circle wide enough that neighbours never overlap, side by side or one above the other.
 */
export function spreadOffsets(count: number): [number, number][] {
  if (count < 1) return [];
  if (count === 1) return [[0, 0]];
  // Neighbours a pin's height apart (and a little more). The circle is never so tight that the pin below the
  // cluster's point covers the folded cluster's dot there: a pin is 41 px tall, the dot 12 px across.
  const chord = CLUSTER_RADIUS_Y_PX + 4;
  const radius = Math.max(SPREAD_MIN_RADIUS_PX, chord / (2 * Math.sin(Math.PI / count)));
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
    return [Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle))];
  });
}
