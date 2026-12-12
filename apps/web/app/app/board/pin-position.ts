type Pixel = { x: number; y: number };
type Point = { longitude: number; latitude: number };

/** The sheet, toolbar and camera padding all change independently. Read the painted target. */
export function crosshairPosition(
  target: Pick<DOMRect, 'left' | 'top'>,
  canvas: Pick<DOMRect, 'left' | 'top'>,
  unproject: (pixel: [number, number]) => { lng: number; lat: number },
): Point {
  const { lng, lat } = unproject([target.left - canvas.left, target.top - canvas.top]);
  return { longitude: wrapLongitude(lng), latitude: lat };
}

export function wrapLongitude(lng: number) {
  return lng >= -180 && lng <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180;
}

/** At street scale only, match a tapped symbol to its point, never to the middle of a long label. */
export function nearbySymbol(
  click: Pixel,
  zoom: number,
  candidates: readonly (Point & { name: string })[],
  project: (position: [number, number]) => Pixel,
) {
  if (zoom < 15) return null;
  let best: (Point & { name: string }) | null = null;
  let radius = 12;
  for (const point of candidates) {
    const { x, y } = project([point.longitude, point.latitude]);
    const distance = Math.hypot(x - click.x, y - click.y);
    if (distance < radius) {
      best = { ...point, longitude: wrapLongitude(point.longitude) };
      radius = distance;
    }
  }
  return best;
}
