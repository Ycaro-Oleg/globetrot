import { describe, expect, it } from 'vitest';
import { reachAnswer } from './answer';
import { plainAmount, reachSearch, readReachQuery } from './query';

const now = new Date('2026-12-21T12:00:00Z');
const read = (search: string, language: 'en' | 'pt' = 'pt') =>
  readReachQuery(Object.fromEntries(new URLSearchParams(search)), language, now);

describe('the address of "Where can I go?"', () => {
  it('shows an example in the language’s own currency until someone answers', () => {
    const pt = read('');
    expect(pt).toMatchObject({ asked: false, days: 7, by: '2027-12' });
    expect(pt.from.id).toBe('sao-paulo');
    expect(pt.monthly.currency).toBe('BRL');
    expect(read('', 'en').monthly.currency).toBe('USD');
    expect(reachAnswer(pt).countriesInTime).toBeGreaterThan(0);
    expect(reachAnswer(read('', 'en')).countriesInTime).toBeGreaterThan(0);
  });

  it('reads amounts the way each language writes them', () => {
    expect(plainAmount(read('de=recife&guardo=1.500').monthly)).toBe('1500');
    expect(plainAmount(read('de=recife&guardo=350,60').monthly)).toBe('351');
    expect(plainAmount(read('from=london&monthly=1,500&currency=GBP', 'en').monthly)).toBe('1500');
    expect(plainAmount(read('from=london&monthly=30000&currency=JPY', 'en').monthly)).toBe('30000');
  });

  it('gives the same answers back from the link it makes', () => {
    for (const query of [
      read('de=fortaleza&guardo=400&tenho=1200&dias=10&ate=2027-07'),
      read('from=london&monthly=250&currency=GBP&days=5&by=2028-03', 'en'),
    ]) {
      expect(query.asked).toBe(true);
      expect(read(reachSearch(query), query.language)).toEqual(query);
    }
  });

  it('does not count the person’s own country among the ones they can go to', () => {
    const answer = reachAnswer(read('de=fortaleza&guardo=280'));
    expect(answer.byCountry.get('BR')!.reach).toBe('in-time');
    expect(answer.countriesInTime).toBe(0);
  });

  it('falls back part by part on anything that makes no sense', () => {
    const query = read('de=marte&guardo=muito&tenho=-5&dias=999&ate=1999-01&moeda=XYZ');
    expect(query).toMatchObject({ days: 7, by: '2027-12' });
    expect(query.from.id).toBe('sao-paulo');
    expect(plainAmount(query.monthly)).toBe('500');
    expect(plainAmount(query.saved)).toBe('0');
    expect(read('ate=2031-01').by).toBe('2027-12');
    expect(Number(plainAmount(read('de=recife&guardo=999999999999').monthly))).toBe(10_000_000);
  });
});
