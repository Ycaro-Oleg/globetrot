import {
  addStop,
  frameOf,
  insertStop,
  moveStop,
  patchStop,
  pushHistory,
  removeStop,
  routeLines,
  toBody,
  updateStop,
  type Stop,
} from './route';

const place = (key: string, latitude: number, longitude: number) => ({
  key,
  name: key,
  countryCode: 'PT',
  region: null,
  latitude,
  longitude,
});

describe('route edits', () => {
  const lisbon = addStop([], place('lisbon', 38.72, -9.14));
  const route = addStop(addStop(lisbon, place('porto', 41.15, -8.61)), place('faro', 37.02, -7.93));

  it('adds a place once, with one night', () => {
    expect(route.map((s) => s.name)).toEqual(['lisbon', 'porto', 'faro']);
    expect(addStop(route, place('porto', 0, 0))).toBe(route);
    expect(route[0]?.nights).toBe(1);
  });

  it('moves up and down within the list, removes, and keeps nights in range', () => {
    expect(moveStop(route, 0, 1).map((s) => s.name)).toEqual(['porto', 'lisbon', 'faro']);
    expect(moveStop(route, 0, -1)).toBe(route);
    expect(removeStop(route, 1).map((s) => s.name)).toEqual(['lisbon', 'faro']);
    expect(updateStop(route, 0, { nights: -3 })[0]?.nights).toBe(0);
    expect(updateStop(route, 0, { nights: 999 })[0]?.nights).toBe(365);
  });

  it('keeps the last 50 states to undo', () => {
    let history: (readonly Stop[])[] = [];
    for (let i = 0; i < 60; i++) history = pushHistory(history, route);
    expect(history).toHaveLength(50);
  });

  it('draws one arc per leg', () => {
    const lines = routeLines(route);
    expect(lines.features).toHaveLength(2);
    expect(lines.features[0]?.geometry.coordinates[0]?.[0]).toBeCloseTo(-9.14, 4);
  });

  it('changes a stop by its key, wherever it moved to, and leaves the rest alone', () => {
    const moved = moveStop(route, 0, 1);
    expect(patchStop(moved, 'lisbon', { nights: 4 })[1]).toMatchObject({
      placeKey: 'lisbon',
      nights: 4,
    });
    expect(patchStop(moved, 'lisbon', (stop) => ({ nights: stop.nights + 1 }))[1]?.nights).toBe(2);
    expect(patchStop(route, 'gone', { nights: 4 })).toBe(route);
  });

  it('puts a removed stop back once, in its place', () => {
    const [lisbonStop] = route;
    const without = removeStop(route, 0);
    expect(insertStop(without, lisbonStop!, 0).map((s) => s.name)).toEqual([
      'lisbon',
      'porto',
      'faro',
    ]);
    expect(insertStop(route, lisbonStop!, 0)).toBe(route);
  });

  it('sends a blank note as no note', () => {
    expect(toBody(updateStop(route, 0, { note: '  ' }))[0]?.note).toBeNull();
    expect(toBody(updateStop(route, 0, { note: ' the tram \n' }))[0]?.note).toBe('the tram');
  });
});

describe('the camera', () => {
  const one = addStop([], place('lisbon', 38.72, -9.14));

  it('starts on the world, looks at a single city up close, and fits a route with its arcs', () => {
    expect(frameOf([])).toEqual({ center: [0, 20], zoom: 1 });
    expect(frameOf(one)).toEqual({ center: [-9.14, 38.72], zoom: 10 });
    const frame = frameOf(addStop(one, place('rome', 41.9, 12.5)));
    if (!('bounds' in frame)) throw new Error('bounds');
    const [west, south, east, north] = frame.bounds;
    expect([west, south, east]).toEqual([
      expect.closeTo(-9.14),
      expect.closeTo(38.72),
      expect.closeTo(12.5),
    ]);
    // The arc bows north of both cities.
    expect(north).toBeGreaterThan(41.9);
  });
});
