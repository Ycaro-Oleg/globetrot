import {
  addStop,
  boundsOf,
  moveStop,
  pushHistory,
  removeStop,
  routeLines,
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

  it('draws one arc per leg and frames every stop', () => {
    const lines = routeLines(route);
    expect(lines.features).toHaveLength(2);
    expect(lines.features[0]?.geometry.coordinates[0]?.[0]).toBeCloseTo(-9.14, 4);
    expect(boundsOf(route)).toEqual([-9.14, 37.02, -7.93, 41.15]);
    expect(boundsOf([])).toBeNull();
  });
});
