import { describe, expect, it } from 'vitest';
import {
  CLUSTER_MAX_ZOOM,
  CLUSTER_RADIUS_PX,
  CLUSTER_RADIUS_Y_PX,
  clusterPins,
  clusterZoomGain,
  spreadOffsets,
} from './pin-clusters';

describe('pin clusters', () => {
  it('groups pins that would overlap, in route order, at their average point', () => {
    const groups = clusterPins([
      { id: 'kyrgyzstan', x: 100, y: 100 },
      { id: 'bishkek', x: 104, y: 92 },
      { id: 'kochkor', x: 110, y: 104 },
      { id: 'karakol', x: 118, y: 98 },
      { id: 'lisbon', x: 600, y: 300 },
    ]);
    expect(groups.map((group) => group.ids)).toEqual([
      ['kyrgyzstan', 'bishkek', 'kochkor', 'karakol'],
      ['lisbon'],
    ]);
    expect(groups[0]!.x).toBeCloseTo(108);
    expect(groups[0]!.y).toBeCloseTo(98.5);
    expect(groups[1]).toEqual({ ids: ['lisbon'], x: 600, y: 300 });
  });

  it('leaves pins alone once they are a pin apart', () => {
    const groups = clusterPins([
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: CLUSTER_RADIUS_PX, y: 0 },
    ]);
    expect(groups.map((group) => group.ids)).toEqual([['a'], ['b']]);
  });

  it('groups pins one above the other while the upper pin covers the lower one', () => {
    // Porto above Coimbra with the map far out: 10 px across, 40 px down, the teardrops overlap.
    const stacked = clusterPins([
      { id: 'porto', x: 300, y: 200 },
      { id: 'coimbra', x: 310, y: 240 },
    ]);
    expect(stacked.map((group) => group.ids)).toEqual([['porto', 'coimbra']]);
    // A pin's height apart, they stand clear of each other.
    const apart = clusterPins([
      { id: 'porto', x: 300, y: 200 },
      { id: 'coimbra', x: 310, y: 200 + CLUSTER_RADIUS_Y_PX + 2 },
    ]);
    expect(apart.map((group) => group.ids)).toEqual([['porto'], ['coimbra']]);
  });

  it('merges the closest pins first, so a far neighbour does not pull a group apart', () => {
    const groups = clusterPins([
      { id: 'a', x: 0, y: 0 },
      { id: 'b', x: 5, y: 0 },
      { id: 'c', x: 50, y: 0 },
      { id: 'd', x: 54, y: 0 },
    ]);
    expect(groups.map((group) => group.ids)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('zooms in just enough to part a cluster, never past the cap', () => {
    const room = { width: 800, height: 600 };
    // 20 px apart in an 800 x 600 room: 600 / 20 = 30x closer, a little under 5 zoom levels.
    expect(
      clusterZoomGain(
        [
          { x: 0, y: 0 },
          { x: 20, y: 20 },
        ],
        room,
        3,
      ),
    ).toBeCloseTo(Math.log2(30));
    expect(
      clusterZoomGain(
        [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
        ],
        room,
        CLUSTER_MAX_ZOOM - 1,
      ),
    ).toBe(1);
  });

  it('fans out instead when the pins share a spot or the map is already close', () => {
    const room = { width: 800, height: 600 };
    const same = [
      { x: 10, y: 10 },
      { x: 10.4, y: 10.2 },
    ];
    expect(clusterZoomGain(same, room, 3)).toBe(0);
    expect(
      clusterZoomGain(
        [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
        ],
        room,
        CLUSTER_MAX_ZOOM - 0.2,
      ),
    ).toBe(0);
    expect(clusterZoomGain([{ x: 0, y: 0 }], room, 3)).toBe(0);
  });

  it('fans pins round a circle, the first on top, no two overlapping', () => {
    for (const count of [2, 3, 4, 6, 9, 14]) {
      const offsets = spreadOffsets(count);
      expect(offsets).toHaveLength(count);
      expect(offsets[0]![0]).toBe(0);
      expect(offsets[0]![1]).toBeLessThan(0);
      // Fanned out, no pair would cluster again: every pair stands outside the overlap ellipse.
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const [x1, y1] = offsets[i]!;
          const [x2, y2] = offsets[j]!;
          expect(
            Math.hypot((x2 - x1) / CLUSTER_RADIUS_PX, (y2 - y1) / CLUSTER_RADIUS_Y_PX),
          ).toBeGreaterThanOrEqual(1);
        }
      }
    }
    expect(spreadOffsets(1)).toEqual([[0, 0]]);
    expect(spreadOffsets(0)).toEqual([]);
  });
});
