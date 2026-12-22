/** Where the route's sheet rests, and where it goes when the finger lets go. Runs on the UI thread. */

export const SNAPS = ['peek', 'half', 'full'] as const;
export type Snap = (typeof SNAPS)[number];

/** The top edge of the sheet at each position, in points from the top of the screen. */
export type Tops = Record<Snap, number>;

export function sheetTops(height: number, headerBottom: number, peekHeight: number): Tops {
  const full = Math.min(headerBottom, height);
  const peek = Math.max(full, height - peekHeight);
  const half = Math.min(peek, Math.max(full, Math.round(height * 0.52)));
  return { full, half, peek };
}

/** The position nearest to where the sheet would coast to: a flick counts for more than the distance dragged. */
export function landing(top: number, velocity: number, tops: Tops): Snap {
  'worklet';
  const target = top + velocity * 0.2;
  let best: Snap = 'half';
  for (const snap of ['full', 'peek'] as const)
    if (Math.abs(tops[snap] - target) < Math.abs(tops[best] - target)) best = snap;
  return best;
}

/** One position up or down, for the buttons; the same one at either end. */
export function step(snap: Snap, by: -1 | 1): Snap {
  return SNAPS[SNAPS.indexOf(snap) + by] ?? snap;
}
