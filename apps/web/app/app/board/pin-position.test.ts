import { describe, it, expect } from 'vitest';
import { crosshairPosition, nearbySymbol, wrapLongitude } from './pin-position';

describe('map pin coordinates', () => {
  it('uses the painted phone crosshair after the sheet moves, relative to the map', () => {
    const map = { left: 8, top: 120 };
    const unproject = ([x, y]: [number, number]) => ({ lng: x / 10, lat: 50 - y / 10 });
    expect(crosshairPosition({ left: 203.5, top: 330 }, map, unproject)).toEqual({
      longitude: 19.55,
      latitude: 29,
    });
    expect(crosshairPosition({ left: 203.5, top: 450 }, map, unproject)).toEqual({
      longitude: 19.55,
      latitude: 17,
    });
  });
  it('handles wrapped copies of the world without rounding the original click', () => {
    expect(wrapLongitude(-540.5)).toBe(179.5);
    expect(wrapLongitude(181)).toBe(-179);
    expect(wrapLongitude(12.341234567)).toBe(12.341234567);
  });
  const project = ([x, y]: [number, number]) => ({ x, y });
  const click = { x: 10, y: 10 };
  const cafe = { name: 'Café', longitude: 9, latitude: 12 };
  const park = { name: 'Park', longitude: 15, latitude: 16 };
  it('matches the nearest point independent of the render order', () => {
    expect(nearbySymbol(click, 16, [park, cafe], project)).toEqual(cafe);
  });
  it('keeps the raw point for distant labels and at regional zoom', () => {
    expect(nearbySymbol(click, 16, [{ ...park, longitude: 25 }], project)).toBeNull();
    expect(nearbySymbol(click, 7, [park], project)).toBeNull();
  });
});
