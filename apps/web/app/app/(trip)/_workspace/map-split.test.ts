import { describe, expect, it } from 'vitest';
import {
  clampShare,
  MAP_SHARE_DEFAULT,
  MAP_SHARE_MAX,
  MAP_SHARE_MIN,
  readShare,
  shareAt,
  shareForKey,
} from './map-split';

describe('the edge between the itinerary and the map', () => {
  it('keeps the map share inside the limits and falls back to the default', () => {
    expect(clampShare(0.1)).toBe(MAP_SHARE_MIN);
    expect(clampShare(0.9)).toBe(MAP_SHARE_MAX);
    expect(clampShare(0.456)).toBe(0.46);
    expect(clampShare('x')).toBe(MAP_SHARE_DEFAULT);
    expect(clampShare(Number.NaN)).toBe(MAP_SHARE_DEFAULT);
  });

  it('reads a saved share and survives a missing or broken one', () => {
    expect(readShare(null)).toBe(MAP_SHARE_DEFAULT);
    expect(readShare('0.6')).toBe(0.6);
    expect(readShare('nonsense')).toBe(MAP_SHARE_DEFAULT);
  });

  it('grows the map with the left arrow and shrinks it with the right one', () => {
    expect(shareForKey(0.42, 'ArrowLeft', false)).toBe(0.46);
    expect(shareForKey(0.42, 'ArrowRight', false)).toBe(0.38);
    expect(shareForKey(0.42, 'ArrowLeft', true)).toBe(0.54);
    expect(shareForKey(0.42, 'Home', false)).toBe(MAP_SHARE_MAX);
    expect(shareForKey(0.42, 'End', false)).toBe(MAP_SHARE_MIN);
    expect(shareForKey(0.42, 'Enter', false)).toBeNull();
  });

  it('turns the pointer position into the map share of the room beside the sidebar', () => {
    // The document starts at 300 px and the workspace ends at 1300 px: 1000 px to share.
    expect(shareAt(800, 300, 1300)).toBe(0.5);
    expect(shareAt(1000, 300, 1300)).toBe(0.3);
    expect(shareAt(1290, 300, 1300)).toBe(MAP_SHARE_MIN);
    expect(shareAt(310, 300, 1300)).toBe(MAP_SHARE_MAX);
    expect(shareAt(500, 300, 300)).toBe(MAP_SHARE_DEFAULT);
  });
});
