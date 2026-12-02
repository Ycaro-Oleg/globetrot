import { SUGGESTED_DESTINATIONS } from '@globetrot/domain';
import { catalogs, SUPPORTED_LOCALES } from '@globetrot/i18n';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/site-url', () => ({ siteOrigin: async () => 'https://globetrot.example' }));

import sitemap from '../sitemap';
import { itineraryPath, pickedCurrency, referencePlan } from './itinerary';

describe('public itineraries (ADR-0028)', () => {
  it('have an address in each language', () => {
    const japan = SUGGESTED_DESTINATIONS.find((destination) => destination.id === 'japan')!;
    expect(itineraryPath(japan, 'pt')).toBe('/roteiros/japao');
    expect(itineraryPath(japan, 'en')).toBe('/itineraries/japan');
  });

  it('show the reference plan with every stop, and cost more in comfort than on a budget', () => {
    for (const destination of SUGGESTED_DESTINATIONS) {
      const budget = referencePlan(destination, 'budget');
      const comfort = referencePlan(destination, 'comfort');
      expect(budget.stops.length).toBe(destination.stops.length);
      expect(comfort.estimate.middle.amountMinor).toBeGreaterThan(
        budget.estimate.middle.amountMinor,
      );
    }
  });

  it('start in reais in Portuguese and US dollars in English, until the visitor picks another', () => {
    expect(pickedCurrency(undefined, 'pt')).toBe('BRL');
    expect(pickedCurrency(undefined, 'en')).toBe('USD');
    expect(pickedCurrency('EUR', 'pt')).toBe('EUR');
    expect(pickedCurrency('BRL', 'en')).toBe('BRL');
    expect(pickedCurrency('XYZ', 'en')).toBe('USD');
  });

  it('say why each experience is worth it, in both languages: a missing text would show its key', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const why: Record<string, string> = catalogs[locale].suggest.why;
      for (const stop of SUGGESTED_DESTINATIONS.flatMap((destination) => destination.stops))
        for (const experience of stop.experiences)
          expect(why[experience.id]?.trim(), `${locale} ${experience.id}`).toBeTruthy();
    }
  });

  it('are listed in the sitemap in both languages', async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain('https://globetrot.example/roteiros/japao');
    expect(urls).toContain('https://globetrot.example/itineraries/argentina-and-uruguay');
  });
});
