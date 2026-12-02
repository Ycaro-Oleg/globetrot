import { describe, expect, it } from 'vitest';
import { createCityIndex, slips } from './cities';

const cities = createCityIndex();
const names = (query: string) =>
  cities.search(query, { language: 'pt-BR', limit: 8 }).map((place) => place.name);

describe('the city index', () => {
  it('forgives a typing slip when nothing matches', () => {
    expect(names('curitba')[0]).toBe('Curitiba');
    expect(names('Fortalesa')[0]).toBe('Fortaleza');
    expect(names('florianopois')[0]).toBe('Florianópolis');
    expect(names('Slavador')[0]).toBe('Salvador');
  });

  it('keeps the exact answer first and invents nothing for noise', () => {
    expect(names('curitiba')[0]).toBe('Curitiba');
    expect(names('xqzwvk')).toEqual([]);
    // Three letters are too few to guess from.
    expect(names('xqz')).toEqual([]);
  });

  it('counts the slips up to the start of the name', () => {
    expect(slips('curitba', 'curitiba', 1)).toBe(1);
    expect(slips('curitb', 'curitiba', 1)).toBe(1);
    expect(slips('slavador', 'salvador', 1)).toBe(1);
    expect(slips('lisboa', 'curitiba', 1)).toBe(2);
  });
});
