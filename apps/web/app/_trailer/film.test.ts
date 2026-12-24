import { describe, expect, it } from 'vitest';
import {
  buildScenes,
  filmLength,
  frameAt,
  nextTime,
  placeStops,
  previousTime,
  sceneAt,
  setUpCamera,
  stopDays,
  totals,
  type TrailerStop,
} from './film';

const stop = (
  name: string,
  latitude: number,
  longitude: number,
  extra: Partial<TrailerStop> = {},
): TrailerStop => ({
  id: name,
  name,
  countryCode: 'PT',
  latitude,
  longitude,
  nights: 2,
  places: [],
  ...extra,
});
const lisbon = stop('Lisbon', 38.72, -9.14, { nights: 3 });
const porto = stop('Porto', 41.16, -8.63);
const rome = stop('Rome', 41.9, 12.5, { countryCode: 'IT' });
const route = [lisbon, porto, rome];
const screens = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

describe('the film’s scenes', () => {
  it('opens, visits every stop in order and ends, one scene right after the other', () => {
    const scenes = buildScenes(route);
    expect(scenes.map((scene) => scene.kind)).toEqual([
      'opening',
      'stop',
      'stop',
      'stop',
      'finale',
    ]);
    expect(scenes.map((scene) => scene.stop)).toEqual([-1, 0, 1, 2, -1]);
    scenes.slice(1).forEach((scene, index) => {
      const before = scenes[index]!;
      expect(scene.start).toBe(before.start + before.travel + before.hold);
    });
  });

  it('stays longer where there is more planned, and never lets a long route drag', () => {
    const busy = buildScenes([{ ...lisbon, places: ['a', 'b', 'c'] }])[1]!;
    expect(busy.hold).toBeGreaterThan(buildScenes([lisbon])[1]!.hold);
    const tour = Array.from({ length: 20 }, (_, index) => stop(`S${index}`, index, index * 9));
    expect(filmLength(buildScenes(tour))).toBeLessThan(100_000);
  });

  it('goes next to the arrival first, then on, and back to the start of a scene first', () => {
    const scenes = buildScenes(route);
    const [opening, first, second] = scenes as [
      (typeof scenes)[0],
      (typeof scenes)[0],
      (typeof scenes)[0],
    ];
    expect(nextTime(scenes, 10)).toBe(first.start);
    expect(nextTime(scenes, first.start + 5)).toBe(first.start + first.travel);
    expect(nextTime(scenes, first.start + first.travel)).toBe(second.start);
    expect(nextTime(scenes, first.start + first.travel, true)).toBe(second.start + second.travel);
    expect(nextTime(scenes, filmLength(scenes) - 1)).toBe(filmLength(scenes));
    expect(previousTime(scenes, second.start + second.travel + 2000)).toBe(
      second.start + second.travel,
    );
    expect(previousTime(scenes, second.start + second.travel + 100)).toBe(
      first.start + first.travel,
    );
    expect(previousTime(scenes, 100)).toBe(opening.start);
    expect(sceneAt(scenes, -5)).toBe(0);
  });
});

describe('the camera', () => {
  it('crosses the Pacific the short way', () => {
    const [tokyo, angeles, lima] = placeStops([
      { latitude: 35.7, longitude: 139.7 },
      { latitude: 34, longitude: -118.2 },
      { latitude: -12, longitude: -77 },
    ]);
    expect(angeles!.x - tokyo!.x).toBeGreaterThan(0);
    expect(angeles!.x - tokyo!.x).toBeLessThan(500);
    expect(lima!.x).toBeGreaterThan(angeles!.x);
  });

  it.each(screens)('keeps the whole route on a $width px screen in the overview', (screen) => {
    const { overview, points } = setUpCamera(route, screen);
    for (const point of points) {
      const x = screen.width / 2 + (point.x - overview.x) * overview.scale;
      const y = screen.height / 2 + (point.y - overview.y) * overview.scale;
      expect(x).toBeGreaterThan(20);
      expect(x).toBeLessThan(screen.width - 20);
      expect(y).toBeGreaterThan(60);
      expect(y).toBeLessThan(screen.height - 40);
    }
  });

  it.each(screens)('never jumps between two moments on a $width px screen', (screen) => {
    const camera = setUpCamera(route, screen);
    const scenes = buildScenes(route);
    let last = frameAt(camera, scenes, 0);
    for (let time = 16; time <= filmLength(scenes); time += 16) {
      const frame = frameAt(camera, scenes, time);
      const moved = Math.hypot(frame.view.x - last.view.x, frame.view.y - last.view.y);
      expect(moved * frame.view.scale).toBeLessThan(120);
      expect(Math.abs(Math.log(frame.view.scale / last.view.scale))).toBeLessThan(0.12);
      last = frame;
    }
  });

  it('opens the photo right over its pin, and closes it before the plane leaves', () => {
    const camera = setUpCamera(route, screens[0]!);
    const scenes = buildScenes(route);
    const second = scenes[2]!;
    const landed = frameAt(camera, scenes, second.start + second.travel + 1000);
    expect(landed).toMatchObject({ photo: 1, window: 1, arrived: true, leg: null, flown: 1 });
    expect(landed.view.x).toBeCloseTo(camera.points[1]!.x);
    const third = scenes[3]!;
    expect(frameAt(camera, scenes, third.start + 100)).toMatchObject({ photo: 1, leg: null });
    const flying = frameAt(camera, scenes, third.start + third.travel / 2);
    expect(flying).toMatchObject({ window: 0, photo: -1, flown: 1, arrived: false });
    expect(flying.leg).toBeGreaterThan(0);
  });

  it('works for a trip of one stop, and for two stops in the same place', () => {
    for (const stops of [[lisbon], [lisbon, { ...lisbon, id: 'again' }]]) {
      const camera = setUpCamera(stops, screens[1]!);
      const scenes = buildScenes(stops);
      for (let time = 0; time <= filmLength(scenes); time += 200) {
        const { view } = frameAt(camera, scenes, time);
        expect([view.x, view.y, view.scale].every(Number.isFinite)).toBe(true);
      }
    }
  });
});

describe('the numbers at the end', () => {
  it('counts a place visited twice once, and adds the straight lines', () => {
    const sum = totals([...route, lisbon]);
    expect(sum).toMatchObject({ nights: 10, places: 3, countries: 2 });
    expect(sum.km).toBeGreaterThan(3500);
    expect(sum.km).toBeLessThan(4500);
  });

  it('numbers the days of each stop, the day of moving on shared by both', () => {
    expect(stopDays([lisbon, { ...porto, nights: 0 }, rome])).toEqual([
      { from: 1, to: 4 },
      { from: 4, to: 4 },
      { from: 4, to: 6 },
    ]);
  });
});
