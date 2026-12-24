import { catalogs, SUPPORTED_LOCALES, type SupportedLocale } from '@globetrot/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildScenes } from './film';
import { SceneWords } from './trailer-player';
import { daysUntil, type Trailer } from './words';
import { WatchTrip } from './watch-trip';

const trailer: Trailer = {
  title: 'Slow Italy',
  startDate: '2027-07-10',
  answer: { status: 'saving', readyMonth: '2027-04' },
  stops: [
    {
      id: '1',
      name: 'Rome',
      countryCode: 'IT',
      latitude: 41.9,
      longitude: 12.5,
      nights: 4,
      places: ['Colosseum', 'Trevi', 'Trastevere', 'Pantheon', 'Vatican', 'Testaccio'],
    },
    {
      id: '2',
      name: 'Siena',
      countryCode: 'IT',
      latitude: 43.3,
      longitude: 11.3,
      nights: 0,
      places: [],
    },
  ],
};

const show = (locale: SupportedLocale, node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  )
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
const words = (locale: SupportedLocale, scene: number, value: Trailer = trailer) =>
  show(
    locale,
    <SceneWords scene={buildScenes(value.stops).at(scene)!} trailer={value} today="2027-07-09" />,
  );

describe.each(SUPPORTED_LOCALES)('the words of the trailer (%s)', (locale) => {
  it('opens with the trip, its dates and the days left', () => {
    const text = words(locale, 0);
    expect(text).toContain('Slow Italy');
    expect(text).toMatch(locale === 'en' ? /Jul 10 to Jul 14/ : /10 de jul\. a 14 de jul\./);
    expect(text).toContain(locale === 'en' ? '1 day to go' : 'Falta 1 dia');
  });

  it('names a stop, its country and its first places, counting the rest', () => {
    const text = words(locale, 1);
    expect(text).toContain('Rome');
    expect(text).toContain(locale === 'en' ? 'Stop 1 of 2 · Italy' : 'Parada 1 de 2 · Itália');
    expect(text).toContain('Pantheon');
    expect(text).not.toContain('Vatican');
    expect(text).toContain(locale === 'en' ? 'and 2 more' : 'e mais 2');
    expect(words(locale, 2)).toContain(locale === 'en' ? 'Day trip' : 'Bate-volta');
  });

  it('ends on the month the person can go, and on the trip’s name when there is none', () => {
    expect(words(locale, -1)).toMatch(locale === 'en' ? /go in April 2027/ : /ir em abril de 2027/);
    expect(words(locale, -1, { ...trailer, answer: null })).toContain('Slow Italy');
  });

  it('shows days, not dates, when only the month is known', () => {
    const open: Trailer = { title: 'Slow Italy', startMonth: '2027-07', stops: trailer.stops };
    expect(words(locale, 0, open)).toContain(locale === 'en' ? 'July 2027' : 'julho de 2027');
    expect(words(locale, 1, open)).toContain(locale === 'en' ? 'days 1 to 5' : 'dias 1 a 5');
    expect(words(locale, 1, open)).not.toMatch(/Jul 1|de jul/);
  });

  it('offers the film only for a trip with stops', () => {
    expect(show(locale, <WatchTrip trailer={trailer} />)).toContain(catalogs[locale].trailer.watch);
    expect(show(locale, <WatchTrip trailer={{ ...trailer, stops: [] }} />).trim()).toBe('');
  });
});

describe('the days left', () => {
  it('counts whole days, across a change of clocks', () => {
    expect(daysUntil('2027-04-03', '2027-03-20')).toBe(14);
    expect(daysUntil('2027-04-03', '2027-04-05')).toBe(-2);
  });
});
