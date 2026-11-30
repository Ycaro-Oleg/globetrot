import { offerPrice, yearlySaving } from './offer';

describe('offer prices', () => {
  it('shows reais only to someone who chose reais, never by language', () => {
    expect(offerPrice('explorer', 'year', 'BRL')).toEqual({ amountMinor: 11900n, currency: 'BRL' });
    expect(offerPrice('explorer', 'month', null)).toEqual({ amountMinor: 499n, currency: 'USD' });
    expect(offerPrice('voyager', 'year', 'EUR').currency).toBe('USD');
  });

  it('says how much the yearly plan saves', () => {
    expect(yearlySaving('explorer', 'USD')).toBe(33);
  });
});
