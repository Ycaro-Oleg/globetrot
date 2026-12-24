import { distanceKm, type LegMode } from '@globetrot/domain';
import { projectWorld, WORLD } from '../../lib/projection';

/**
 * The trip's trailer as plain maths: when each scene starts, where the camera looks and where the plane is at any
 * moment. One clock drives everything (the map, the plane, the photo's window, the progress bars), so pausing,
 * going back and jumping ahead always land on an exact picture.
 */

export interface TrailerStop {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly nights: number;
  /** How the person goes on from this stop, when they said so. */
  readonly legMode?: LegMode | null;
  /** What is planned there, in order. */
  readonly places: readonly string[];
}

export type SceneKind = 'opening' | 'stop' | 'finale';

export interface Scene {
  readonly kind: SceneKind;
  /** The stop it shows; -1 for the opening and the finale. */
  readonly stop: number;
  readonly start: number;
  /** Getting there: the last photo closes, then the camera flies. */
  readonly travel: number;
  /** Being there. The finale's never runs out: it waits for the person. */
  readonly hold: number;
}

/** The photo's window opens in this time and closes a little faster. */
export const WINDOW_OPEN = 800;
export const WINDOW_CLOSE = 450;
/** How many of a stop's places the film names; the rest are counted. */
export const PLACES_SHOWN = 4;
/** Longer routes play each stop faster, so a world tour does not take five minutes. */
const FULL_LENGTH_STOPS = 7;

const OPENING_HOLD = 3800;
const APPROACH = 1700;
const FLIGHT = 2300;
const STOP_HOLD = 3400;
const PER_PLACE = 450;
const PULL_BACK = 1700;
const FINALE_HOLD = 1200;

export function buildScenes(stops: readonly TrailerStop[]): Scene[] {
  const pace = Math.max(0.6, Math.min(1, FULL_LENGTH_STOPS / Math.max(1, stops.length)));
  let at = 0;
  const scene = (kind: SceneKind, stop: number, travel: number, hold: number): Scene => {
    const next = { kind, stop, start: at, travel: Math.round(travel), hold: Math.round(hold) };
    at += next.travel + next.hold;
    return next;
  };
  return [
    scene('opening', -1, 0, OPENING_HOLD),
    ...stops.map((stop, index) =>
      scene(
        'stop',
        index,
        index === 0 ? APPROACH : WINDOW_CLOSE + FLIGHT * pace,
        (STOP_HOLD + Math.min(stop.places.length, PLACES_SHOWN) * PER_PLACE) * pace,
      ),
    ),
    scene('finale', -1, WINDOW_CLOSE + PULL_BACK, FINALE_HOLD),
  ];
}

export const filmLength = (scenes: readonly Scene[]) => {
  const last = scenes[scenes.length - 1];
  return last ? last.start + last.travel + last.hold : 0;
};

export function sceneAt(scenes: readonly Scene[], time: number): number {
  for (let index = scenes.length - 1; index > 0; index--) {
    if (time >= scenes[index]!.start) return index;
  }
  return 0;
}

/** Where "Next" goes: to the end of the journey while travelling, else on to the next scene. */
export function nextTime(scenes: readonly Scene[], time: number, skipTravel = false): number {
  const index = sceneAt(scenes, time);
  const scene = scenes[index]!;
  if (time < scene.start + scene.travel) return scene.start + scene.travel;
  const next = scenes[index + 1];
  if (!next) return filmLength(scenes);
  return skipTravel ? next.start + next.travel : next.start;
}

/** Where "Back" goes: the start of this scene, or the one before when it has just begun. */
export function previousTime(scenes: readonly Scene[], time: number, skipTravel = false): number {
  const index = sceneAt(scenes, time);
  const scene = scenes[index]!;
  const arrival = scene.start + scene.travel;
  if (!skipTravel && time > arrival + 1500) return arrival;
  const before = scenes[Math.max(0, index - 1)]!;
  return before.start + before.travel;
}

export interface XY {
  readonly x: number;
  readonly y: number;
}

/**
 * The stops on the drawn world, each next one placed the short way round: Tokyo to Los Angeles crosses the Pacific
 * instead of flying back over Europe, so `x` may leave the 0 to 1000 of one world.
 */
export function placeStops(stops: readonly Pick<TrailerStop, 'latitude' | 'longitude'>[]): XY[] {
  let last: number | null = null;
  return stops.map((stop) => {
    const { x: raw, y } = projectWorld(stop.longitude, stop.latitude);
    let x = raw;
    if (last !== null) x += Math.round((last - x) / WORLD.width) * WORLD.width;
    last = x;
    return { x, y };
  });
}

const lerp = (from: number, to: number, at: number) => from + (to - from) * at;
export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const easeInOut = (at: number) => (at < 0.5 ? 4 * at ** 3 : 1 - (-2 * at + 2) ** 3 / 2);
export const easeOut = (at: number) => 1 - (1 - at) ** 4;

const control = (a: XY, b: XY): XY => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2 - Math.hypot(b.x - a.x, b.y - a.y) * 0.22,
});

/** A point of the leg's arc, and which way the plane's nose points there (radians, 0 = up). */
export function onArc(a: XY, b: XY, at: number): XY & { readonly heading: number } {
  const c = control(a, b);
  const rest = 1 - at;
  const dx = 2 * rest * (c.x - a.x) + 2 * at * (b.x - c.x);
  const dy = 2 * rest * (c.y - a.y) + 2 * at * (b.y - c.y);
  return {
    x: rest * rest * a.x + 2 * rest * at * c.x + at * at * b.x,
    y: rest * rest * a.y + 2 * rest * at * c.y + at * at * b.y,
    heading: dx === 0 && dy === 0 ? 0 : Math.atan2(dx, -dy),
  };
}

export interface Screen {
  readonly width: number;
  readonly height: number;
}
/** What the camera shows: the world's point at the middle of the screen, and pixels per world unit. */
export interface View extends XY {
  readonly scale: number;
}
export interface Room {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** The view that shows every point inside the room left by the words around it, never closer than `closest`. */
export function fit(points: readonly XY[], screen: Screen, room: Room, closest: number): View {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const width = Math.max(40, screen.width - room.left - room.right);
  const height = Math.max(40, screen.height - room.top - room.bottom);
  const scale = Math.min(
    closest,
    width / Math.max(maxX - minX, 1e-6),
    height / Math.max(maxY - minY, 1e-6),
  );
  return {
    x: (minX + maxX) / 2 - (room.left - room.right) / 2 / scale,
    y: (minY + maxY) / 2 - (room.top - room.bottom) / 2 / scale,
    scale,
  };
}

/** World units across the screen's short side: how near a stop looks, and the nearest a short hop goes. */
const NEAR = 24;
const NEAREST = 7;

/** Where the camera stands for each scene, for one screen size. */
export interface Camera {
  readonly points: readonly XY[];
  readonly overview: View;
  readonly stops: readonly View[];
  /** Per leg (from stop `index` to the next): the scale that keeps both ends on the screen. */
  readonly legs: readonly number[];
}

/** Another frame than the screen's own: the room the words leave for the route, and how high the pin stands. */
export interface Framing {
  readonly room: Room;
  readonly pin: number;
}

export function setUpCamera(
  stops: readonly TrailerStop[],
  screen: Screen,
  framing?: Framing,
): Camera {
  const points = placeStops(stops);
  const short = Math.min(screen.width, screen.height);
  const wide = screen.width > screen.height * 1.1;
  // The words sit at the foot of a phone, and at the left of a wide screen's foot: the route keeps clear of them.
  const room: Room = framing
    ? framing.room
    : wide
      ? { top: 110, right: 90, bottom: 90, left: screen.width * 0.5 }
      : { top: 120, right: 56, bottom: screen.height * 0.48, left: 56 };
  const arcs = points.slice(1).map((point, index) => onArc(points[index]!, point, 0.5));
  const legs = points.slice(1).map((point, index) => {
    const from = points[index]!;
    return Math.min(
      (screen.width * 0.62) / Math.max(Math.abs(point.x - from.x), 1e-6),
      (screen.height * 0.5) / Math.max(Math.abs(point.y - from.y), 1e-6),
    );
  });
  return {
    points,
    overview: fit([...points, ...arcs], screen, room, short / NEAR),
    stops: points.map((point, index) => {
      // As near as a city reads, or nearer when a neighbour is a short hop away.
      const scale = Math.min(
        short / NEAREST,
        Math.max(short / NEAR, legs[index - 1] ?? 0, legs[index] ?? 0),
      );
      const raised = framing ? screen.height / 2 - framing.pin : 0;
      return { x: point.x, y: point.y + raised / scale, scale };
    }),
    legs,
  };
}

/** The camera between two views: the zoom eases in steps the eye reads as even, dipping to `via` halfway. */
function between(from: View, to: View, at: number, via?: number): View {
  const base = lerp(Math.log(from.scale), Math.log(to.scale), at);
  const middle = (Math.log(from.scale) + Math.log(to.scale)) / 2;
  const dip = via === undefined ? 0 : Math.max(0, middle - Math.log(via));
  return {
    x: lerp(from.x, to.x, at),
    y: lerp(from.y, to.y, at),
    scale: Math.exp(base - dip * Math.sin(Math.PI * at)),
  };
}

export interface Frame {
  readonly scene: number;
  readonly view: View;
  /** Legs already flown, and how far along the current one the plane is (null on the ground). */
  readonly flown: number;
  readonly leg: number | null;
  /** How open the photo's window is, 0 to 1. */
  readonly window: number;
  /** The stop whose photo that window shows; -1 with none. */
  readonly photo: number;
  /** The words of this scene are up (the travel is over). */
  readonly arrived: boolean;
}

/** Everything the screen shows at a moment. */
export function frameAt(camera: Camera, scenes: readonly Scene[], time: number): Frame {
  const index = sceneAt(scenes, time);
  const scene = scenes[index]!;
  const since = Math.max(0, time - scene.start);
  const arrived = since >= scene.travel;
  const last = camera.points.length - 1;

  if (scene.kind === 'opening') {
    // A slow push in, so the first picture breathes.
    const push = 1 + 0.06 * easeOut(clamp01(since / scene.hold));
    const { overview } = camera;
    return {
      scene: index,
      view: { ...overview, scale: overview.scale * push },
      flown: 0,
      leg: null,
      window: 0,
      photo: -1,
      arrived: true,
    };
  }

  const before = scene.kind === 'finale' ? last : scene.stop - 1;
  const closing = before >= 0 ? WINDOW_CLOSE : 0;
  if (!arrived && since < closing) {
    return {
      scene: index,
      view: camera.stops[before]!,
      flown: before,
      leg: null,
      window: 1 - easeInOut(since / closing),
      photo: before,
      arrived: false,
    };
  }

  const at = arrived ? 1 : clamp01((since - closing) / Math.max(1, scene.travel - closing));
  if (scene.kind === 'finale') {
    return {
      scene: index,
      view: between(camera.stops[last]!, camera.overview, easeInOut(at)),
      flown: last,
      leg: null,
      window: 0,
      photo: -1,
      arrived,
    };
  }

  const stop = scene.stop;
  const target = camera.stops[stop]!;
  if (arrived) {
    return {
      scene: index,
      view: target,
      flown: stop,
      leg: null,
      window: easeOut(clamp01((since - scene.travel) / WINDOW_OPEN)),
      photo: stop,
      arrived: true,
    };
  }
  if (stop === 0) {
    const from = { ...camera.overview, scale: camera.overview.scale * 1.06 };
    return {
      scene: index,
      view: between(from, target, easeInOut(at)),
      flown: 0,
      leg: null,
      window: 0,
      photo: -1,
      arrived: false,
    };
  }
  const eased = easeInOut(at);
  const from = camera.points[stop - 1]!;
  const to = camera.points[stop]!;
  const plane = onArc(from, to, eased);
  const path = between(camera.stops[stop - 1]!, target, eased, camera.legs[stop - 1]!);
  // The camera leans with the plane as it climbs, and is straight over the pin at both ends.
  const lean = Math.sin(Math.PI * eased) * 0.5;
  return {
    scene: index,
    view: { ...path, x: lerp(path.x, plane.x, lean), y: lerp(path.y, plane.y, lean) },
    flown: stop - 1,
    leg: eased,
    window: 0,
    photo: -1,
    arrived: false,
  };
}

/** How much the stops' names show on the map: on the opening and the finale, where there is room for them. */
export function namesAt(scene: Scene, time: number): number {
  if (scene.kind === 'stop') return 0;
  if (scene.kind === 'opening') return 1;
  return Math.max(0, 1 - Math.max(0, scene.start + scene.travel - time) / 500);
}

/** The whole route is flown: the finale, once the last photo has closed. */
export const routeDone = (scene: Scene, time: number) =>
  scene.kind === 'finale' && time - scene.start > WINDOW_CLOSE;

export interface Totals {
  readonly nights: number;
  readonly places: number;
  readonly countries: number;
  /** Straight lines between the stops: an approximation, said as one. */
  readonly km: number;
}

export function totals(stops: readonly TrailerStop[]): Totals {
  return {
    nights: stops.reduce((sum, stop) => sum + stop.nights, 0),
    places: new Set(stops.map((stop) => `${stop.name}|${stop.countryCode ?? ''}`)).size,
    countries: new Set(stops.map((stop) => stop.countryCode).filter(Boolean)).size,
    km: Math.round(
      stops.slice(1).reduce((sum, stop, index) => sum + distanceKm(stops[index]!, stop), 0),
    ),
  };
}

/** The first and last day (1, 2, 3…) spent at each stop: the last one is the day of moving on. */
export function stopDays(stops: readonly TrailerStop[]): { from: number; to: number }[] {
  let day = 1;
  return stops.map((stop) => {
    const from = day;
    day += stop.nights;
    return { from, to: day };
  });
}
