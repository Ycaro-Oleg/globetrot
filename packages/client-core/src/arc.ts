/** Airmail arcs between two places, as the web board draws them (moved from apps/web, shared with the apps). */

export const toMercator = (lng: number, lat: number) => {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const s = Math.sin((clamped * Math.PI) / 180);
  return [(lng + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)] as const;
};
const fromMercator = (x: number, y: number) =>
  [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI] as const;

/**
 * A gentle arc between two places, drawn as a quadratic curve in Mercator space (so it looks the same at every
 * zoom). It bows "up" on the map by `bow` of its length (a negative `bow` bows it down: a connection drawn beside the route's own leg). Returns `steps + 1` [lng, lat] points, from `a` to `b`.
 */
export function arcBetween(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
  steps = 64,
  bow = 0.2,
): [number, number][] {
  const [ax, ay] = toMercator(a.longitude, a.latitude);
  const [bx, by] = toMercator(b.longitude, b.latitude);
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy) || 1e-9;
  let nx = -dy / length;
  let ny = dx / length;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const cx = (ax + bx) / 2 + nx * length * bow;
  const cy = (ay + by) / 2 + ny * length * bow;
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const [lng, lat] = fromMercator(
      u * u * ax + 2 * u * t * cx + t * t * bx,
      u * u * ay + 2 * u * t * cy + t * t * by,
    );
    points.push([lng, lat]);
  }
  return points;
}
