import { projectWorld, WORLD } from '../../lib/projection';
import { onArc, type Frame, type Screen, type TrailerStop, type View, type XY } from './film';

/** The world the camera flies over: the brand's halftone land on a plain sea, drawn on a canvas. */

type Ring = readonly (readonly [number, number])[];
type Feature = {
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
};

let land: Promise<Path2D | null> | null = null;

/** Every country as one path in world units, read once per visit; null (a plain sea) when it cannot be read. */
export function loadLand(): Promise<Path2D | null> {
  land ??= fetch('/geo/countries-110m.json')
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error('no map'))))
    .then((data: { features: Feature[] }) => {
      const path = new Path2D();
      for (const { geometry } of data.features) {
        const polygons = (
          geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
        ) as Ring[][];
        for (const ring of polygons.flat()) {
          if (ring.every(([, latitude]) => latitude < -55)) continue;
          // Rounded corners: the outline is a coarse one, and up close its straight edges would show.
          const corners = ring
            .slice(0, -1)
            .map(([longitude, latitude]) => projectWorld(longitude, latitude));
          corners.forEach((corner, index) => {
            const next = corners[(index + 1) % corners.length]!;
            const x = (corner.x + next.x) / 2;
            const y = (corner.y + next.y) / 2;
            if (index === 0) path.moveTo(x, y);
            else path.quadraticCurveTo(corner.x, corner.y, x, y);
          });
          const [first, second] = corners;
          if (first && second) {
            path.quadraticCurveTo(
              first.x,
              first.y,
              (first.x + second.x) / 2,
              (first.y + second.y) / 2,
            );
          }
          path.closePath();
        }
      }
      return path;
    })
    .catch(() => {
      land = null; // Try again the next time the film opens.
      return null;
    });
  return land;
}

export interface MapInk {
  readonly sea: string;
  readonly dots: string;
  readonly line: string;
  readonly accent: string;
  readonly number: string;
}

/** The smallest space between two dots on the screen, in CSS pixels; it doubles before a finer row fades in. */
const DOT_GAP = 7;
const TILE = 48;
const tiles = new Map<string, HTMLCanvasElement>();

/** One dot in a square tile. Its size on the screen stays the same however far the camera is. */
function dotTile(colour: string, radius: number): HTMLCanvasElement {
  const key = `${colour}:${radius.toFixed(1)}`;
  const known = tiles.get(key);
  if (known) return known;
  const tile = document.createElement('canvas');
  tile.width = tile.height = TILE;
  const ink = tile.getContext('2d');
  if (ink) {
    ink.fillStyle = colour;
    ink.beginPath();
    ink.arc(TILE / 2, TILE / 2, radius, 0, Math.PI * 2);
    ink.fill();
  }
  tiles.set(key, tile);
  return tile;
}

export interface MapScene {
  readonly stops: readonly TrailerStop[];
  readonly points: readonly XY[];
  readonly land: Path2D | null;
  readonly ink: MapInk;
  readonly font: string;
  /** Names next to the pins: on the opening and the finale, where there is room for them. */
  readonly names: number;
  /** The whole route in full ink (the finale). */
  readonly done: boolean;
}

const toScreen = (view: View, screen: Screen, point: XY): XY => ({
  x: screen.width / 2 + (point.x - view.x) * view.scale,
  y: screen.height / 2 + (point.y - view.y) * view.scale,
});

function drawLand(
  context: CanvasRenderingContext2D,
  view: View,
  screen: Screen,
  density: number,
  path: Path2D,
  dots: string,
) {
  // The dots belong to the world, not to the screen: as the camera nears, a finer grid fades in between them.
  const octave = Math.log2(view.scale / DOT_GAP);
  const step = 2 ** -Math.floor(octave);
  const fine = octave - Math.floor(octave);
  const half = screen.width / 2 / view.scale;
  const first = Math.floor((view.x - half) / WORLD.width);
  const last = Math.floor((view.x + half) / WORLD.width);
  for (let world = first; world <= last; world++) {
    context.save();
    context.setTransform(
      density * view.scale,
      0,
      0,
      density * view.scale,
      density * (screen.width / 2 + (world * WORLD.width - view.x) * view.scale),
      density * (screen.height / 2 - view.y * view.scale),
    );
    context.globalAlpha = 0.14;
    context.fillStyle = dots;
    context.fill(path);
    for (const [gap, alpha] of [
      [step, 1],
      [step / 2, fine],
    ] as const) {
      if (alpha < 0.03) continue;
      const cell = gap * view.scale;
      const pattern = context.createPattern(
        dotTile(dots, Math.min(TILE / 2, (1.55 / cell) * TILE)),
        'repeat',
      );
      if (!pattern) continue;
      const size = gap / TILE;
      // The finer grid shares its points with the wider one, so nothing jumps when one takes over.
      pattern.setTransform(new DOMMatrix([size, 0, 0, size, -gap / 2, -gap / 2]));
      context.globalAlpha = 0.85 * alpha;
      context.fillStyle = pattern;
      context.fill(path);
    }
    context.restore();
  }
}

function drawLeg(
  context: CanvasRenderingContext2D,
  view: View,
  screen: Screen,
  from: XY,
  to: XY,
  until = 1,
) {
  const steps = Math.max(2, Math.ceil(40 * until));
  context.beginPath();
  for (let index = 0; index <= steps; index++) {
    const { x, y } = toScreen(view, screen, onArc(from, to, (index / steps) * until));
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.stroke();
}

/** One picture of the film's map. Decorative: the words over it say where the trip is. */
export function drawMap(
  context: CanvasRenderingContext2D,
  screen: Screen,
  density: number,
  frame: Frame,
  scene: MapScene,
) {
  const { view } = frame;
  const { points, ink, stops } = scene;
  context.setTransform(density, 0, 0, density, 0, 0);
  context.globalAlpha = 1;
  context.fillStyle = ink.sea;
  context.fillRect(0, 0, screen.width, screen.height);
  // The photo covers everything: nothing under it is worth drawing.
  if (frame.window >= 1) return;
  if (scene.land) drawLand(context, view, screen, density, scene.land, ink.dots);

  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = ink.line;
  points.slice(1).forEach((point, index) => {
    const from = points[index]!;
    const flown = scene.done || index < frame.flown;
    context.globalAlpha = flown ? 1 : 0.6;
    context.lineWidth = flown ? 3 : 2;
    context.setLineDash(flown ? [] : [1, 8]);
    drawLeg(context, view, screen, from, point);
  });
  context.setLineDash([]);
  context.globalAlpha = 1;
  if (frame.leg !== null) {
    const from = points[frame.flown]!;
    const to = points[frame.flown + 1]!;
    context.lineWidth = 3.5;
    drawLeg(context, view, screen, from, to, frame.leg);
    // The plane's shadow follows the ground, under the arc.
    const height = Math.sin(Math.PI * frame.leg);
    const ground = toScreen(view, screen, {
      x: from.x + (to.x - from.x) * frame.leg,
      y: from.y + (to.y - from.y) * frame.leg,
    });
    context.fillStyle = '#000';
    context.globalAlpha = 0.24 - 0.12 * height;
    context.beginPath();
    context.ellipse(ground.x, ground.y, 13 + 5 * height, 7 + 3 * height, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  const taken: { left: number; right: number; y: number }[] = [];
  const current = frame.leg !== null ? frame.flown + 1 : frame.flown;
  const labels = scene.names > 0;
  points.forEach((point, index) => {
    const { x, y } = toScreen(view, screen, point);
    if (x < -60 || y < -60 || x > screen.width + 60 || y > screen.height + 60) return;
    const here = !scene.done && !labels && index === current;
    const radius = here ? 16 : 13;
    context.beginPath();
    context.arc(x, y, radius + 3, 0, Math.PI * 2);
    context.fillStyle = here ? ink.accent : ink.sea;
    context.globalAlpha = here ? 0.35 : 1;
    context.fill();
    context.globalAlpha = 1;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = here ? ink.accent : ink.line;
    context.fill();
    context.fillStyle = here ? '#fff' : ink.number;
    context.font = `700 ${here ? 15 : 13}px ${scene.font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(index + 1), x, y + 0.5);
    if (!labels) return;
    const name = stops[index]!.name;
    context.font = `650 15px ${scene.font}`;
    const width = context.measureText(name).width;
    const toLeft = x + radius + 10 + width > screen.width - 12;
    const left = toLeft ? x - radius - 10 - width : x + radius + 10;
    const clash =
      left < 8 ||
      taken.some(
        (other) => Math.abs(other.y - y) < 24 && left < other.right && other.left < left + width,
      ) ||
      points.some((other, at) => {
        if (at === index) return false;
        const dot = toScreen(view, screen, other);
        return Math.abs(dot.y - y) < 24 && dot.x > left - 16 && dot.x < left + width + 16;
      });
    if (clash) return;
    taken.push({ left: left - 8, right: left + width + 8, y });
    context.globalAlpha = scene.names;
    context.textAlign = 'left';
    context.lineWidth = 5;
    context.strokeStyle = ink.sea;
    context.strokeText(name, left, y + 0.5);
    context.fillStyle = ink.line;
    context.fillText(name, left, y + 0.5);
    context.globalAlpha = 1;
  });
}
