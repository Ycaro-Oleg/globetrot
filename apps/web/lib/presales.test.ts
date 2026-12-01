import { describe, expect, it } from 'vitest';
import { bothLanguages, originTotals, share, type OriginRow } from './presales';

describe('the pre-sales tables (#202)', () => {
  it('adds a count up over both languages', () => {
    expect(
      bothLanguages(
        { en: { total: 3, confirmed: 1 }, 'pt-BR': { total: 4, confirmed: 2 } },
        'total',
      ),
    ).toBe(7);
  });

  it('gives a whole-number share, and nothing when there is nothing to divide by', () => {
    expect(share(1, 3)).toBe(33);
    expect(share(2, 3)).toBe(67);
    expect(share(0, 0)).toBeNull();
  });

  it('totals an origin group per week', () => {
    const counts = (leads: number, signups: number) => ({ leads, signups });
    const row: OriginRow = {
      value: 'x',
      last7: { en: counts(1, 2), 'pt-BR': counts(3, 4) },
      previous7: { en: counts(0, 1), 'pt-BR': counts(0, 0) },
    };
    expect(originTotals(row, 'last7')).toEqual({ leads: 4, signups: 6 });
    expect(originTotals(row, 'previous7')).toEqual({ leads: 0, signups: 1 });
  });
});
