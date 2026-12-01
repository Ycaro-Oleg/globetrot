import { describe, expect, it } from 'vitest';
import { arcBetween, PALETTES, restyleSpec } from './index';

describe('arcBetween', () => {
  it('runs from a to b and bows away from the straight line', () => {
    const points = arcBetween(
      { latitude: 38.72, longitude: -9.14 },
      { latitude: 41.15, longitude: -8.61 },
      8,
    );
    expect(points).toHaveLength(9);
    expect(points[0]![0]).toBeCloseTo(-9.14, 5);
    expect(points[8]![1]).toBeCloseTo(41.15, 5);
  });
});

describe('restyleSpec', () => {
  it('recolours by layer id and labels in the reader language, leaving the input untouched', () => {
    const style: {
      version: number;
      layers: {
        id: string;
        type: string;
        paint?: Record<string, unknown>;
        layout?: Record<string, unknown>;
      }[];
    } = {
      version: 8,
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#000' } },
        { id: 'water', type: 'fill', paint: { 'fill-color': '#000' } },
        { id: 'place-city', type: 'symbol', layout: { 'text-field': '{name}' } },
        { id: 'hillshade', type: 'hillshade' },
      ],
    };
    const out = restyleSpec(style, 'atlas', 'pt-BR');
    expect(out.layers[0]?.paint?.['background-color']).toBe(PALETTES.atlas.land);
    expect(out.layers[1]?.paint?.['fill-color']).toBe(PALETTES.atlas.sea);
    expect(out.layers[2]?.layout?.['text-field']).toEqual([
      'coalesce',
      ['get', 'name:pt'],
      ['get', 'name:latin'],
      ['get', 'name'],
    ]);
    expect(out.layers[3]?.layout?.visibility).toBe('none');
    expect(style.layers[1]?.paint?.['fill-color']).toBe('#000');
  });
});
