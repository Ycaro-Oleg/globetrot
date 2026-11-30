import { describe, expect, it } from 'vitest';
import {
  countryKey,
  countryPoints,
  fold,
  isCountryKey,
  labelPoint,
  searchCountries,
} from './country-places';

const POINTS = new Map<string, [number, number]>([
  ['KG', [74.6, 41.4]],
  ['KZ', [67.3, 48.2]],
  ['PT', [-8.0, 39.6]],
  ['JP', [138.0, 36.5]],
]);

describe('countries as places', () => {
  it('finds a country typed in Portuguese, with or without accents, named in the person’s language', () => {
    const [first] = searchCountries('Quirguistão', 'pt-BR', POINTS);
    expect(first).toMatchObject({ id: 'country:KG', countryCode: 'KG', name: 'Quirguistão' });
    expect(searchCountries('quirguistao', 'pt-BR', POINTS)[0]?.id).toBe('country:KG');
  });

  it('finds it in English too, whatever the app’s language', () => {
    expect(searchCountries('Kyrgyz', 'pt-BR', POINTS)[0]?.id).toBe('country:KG');
    expect(searchCountries('japão', 'en', POINTS)[0]).toMatchObject({
      id: 'country:JP',
      name: 'Japan',
    });
  });

  it('ranks names that start with the text first and ignores one letter', () => {
    expect(searchCountries('k', 'en', POINTS)).toEqual([]);
    expect(searchCountries('ka', 'en', POINTS).map((place) => place.id)).toEqual(['country:KZ']);
  });

  it('places a country at the centroid of its largest piece', () => {
    const square = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
      [0, 0],
    ] as const;
    const islet = [
      [10, 10],
      [11, 10],
      [11, 11],
      [10, 10],
    ] as const;
    expect(labelPoint({ type: 'MultiPolygon', coordinates: [[islet], [square]] })).toEqual([2, 2]);
    const points = countryPoints({
      features: [
        { properties: { iso: 'XX' }, geometry: { type: 'Polygon', coordinates: [square] } },
        { properties: { iso: '-99' }, geometry: { type: 'Polygon', coordinates: [square] } },
        { properties: {}, geometry: null },
      ],
    });
    expect([...points]).toEqual([['XX', [2, 2]]]);
  });

  it('keys country stops apart from cities', () => {
    expect(countryKey('KG')).toBe('country:KG');
    expect(isCountryKey('country:KG')).toBe(true);
    expect(isCountryKey('geoapify:123')).toBe(false);
    expect(fold('  São  Tomé ')).toBe('sao tome');
  });
});
