import { catalogs, SUPPORTED_LOCALES } from '@globetrot/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions', () => ({ checkIn: vi.fn(), addPhaseTask: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/app/today',
}));
vi.mock('../pip/actions', () => ({ pipContext: vi.fn(), askPip: vi.fn(), decide: vi.fn() }));

import { directionsUrl } from '../../../lib/directions';
import { TodayView, type HabitData } from './today-view';

const habit: HabitData = {
  week: '2026-W48',
  checkedIn: null,
  streak: 3,
  suggested: { amount: '200.00', currency: 'BRL' },
  countdown: { daysLeft: 49, phase: 'three-months', tasks: ['insurance', 'stays', 'vaccines'] },
};
const trip = { id: 't1', title: 'Lisboa', canEdit: true };

describe.each(SUPPORTED_LOCALES)('today (%s)', (locale) => {
  const copy = catalogs[locale].todayPage;
  const render = (props: Parameters<typeof TodayView>[0]) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
        <TodayView {...props} />
      </NextIntlClientProvider>,
    );

  it('counts down, keeps the streak and offers a week of the monthly amount', () => {
    const html = render({ trip, habit });
    expect(html).toMatch(/49/);
    expect(html).toContain(copy.phase['three-months']);
    expect(html).toContain(copy.tasks.insurance);
    expect(html).toContain('value="200"');
    expect(html).toContain(copy.checkIn);
    expect(html).not.toMatch(/todayPage\./);
  });

  it('says what was checked in this week, and invites a date when the trip has none', () => {
    const done = render({
      trip,
      habit: {
        ...habit,
        checkedIn: { amount: '250.00', currency: 'BRL' },
        countdown: { daysLeft: null, phase: null, tasks: [] },
      },
    });
    expect(done).toContain(copy.changeCheckIn);
    expect(done).toContain(copy.noDate);
    expect(render({ trip: null, habit: null })).toContain(copy.noTrip);
  });

  const road = {
    startDate: '2027-03-10',
    stops: [
      { id: 'lis', name: 'Lisboa', nights: 2 },
      { id: 'por', name: 'Porto', nights: 1 },
    ],
    places: [
      { id: 'p1', name: 'Torre de Belém', minutes: 90, day: 2, destinationId: 'lis' },
      { id: 'p2', name: 'Pastéis de Belém', minutes: 30, day: 2, destinationId: 'lis' },
      { id: 'p3', name: 'Ribeira', minutes: 60, day: 3, destinationId: 'por' },
    ],
    pip: true,
  };

  it('while travelling, shows today’s stop and plan with directions, then tomorrow', () => {
    const html = render({ trip, habit, road: { ...road, today: '2027-03-11' } });
    const copy = catalogs[locale].todayPage.road;
    expect(html).toContain('Torre de Belém');
    expect(html).toContain('Pastéis de Belém');
    expect(html).not.toContain('Ribeira');
    expect(html).toContain(copy.directions);
    expect(html).toContain('google.com/maps/search');
    expect(html).toContain(catalogs[locale].pipPage.askFrom.today);
    // Today's card comes before the savings check-in.
    expect(html.indexOf('Torre de Belém')).toBeLessThan(html.indexOf(copy.directions) + 1);
    expect(html.indexOf('data-road')).toBeLessThan(
      html.indexOf(catalogs[locale].todayPage.checkIn),
    );
    expect(html).not.toMatch(/todayPage\./);
  });

  it('says when nothing is planned today, and stays out of the way outside the trip dates', () => {
    const empty = render({ trip, habit, road: { ...road, today: '2027-03-10', pip: false } });
    expect(empty).toContain(catalogs[locale].todayPage.road.empty);
    expect(empty).not.toContain(catalogs[locale].pipPage.askFrom.today);
    const before = render({ trip, habit, road: { ...road, today: '2027-03-01' } });
    expect(before).not.toContain('data-road');
  });
});

describe('directions', () => {
  it('searches the place in its city', () => {
    expect(directionsUrl('Torre de Belém', 'Lisboa')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Torre%20de%20Bel%C3%A9m%2C%20Lisboa',
    );
  });
});
