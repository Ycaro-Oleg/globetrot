import { describe, expect, it } from 'vitest';
import type { SharedTrip } from '../../lib/shared-trip';
import type { DestinationView, TripPhotos } from '../../lib/trips';
import { photosInOrder, trailerOfSharedTrip, trailerOfTrip } from './from-trip';

const stop = (id: string, name: string, nights: number) =>
  ({
    id,
    name,
    nights,
    countryCode: 'PT',
    latitude: 38.7,
    longitude: -9.1,
    legMode: 'train',
  }) as DestinationView;
const route = [stop('a', 'Lisbon', 3), stop('b', 'Porto', 2)];

describe('the trailer of your own trip', () => {
  it('names what is planned in the order of the days, then what is marked on the map, each once', () => {
    const { stops, startDate } = trailerOfTrip(
      { title: 'Portugal', startDate: '2027-03-14' },
      route,
      [
        { name: 'Alfama', day: 2, destinationId: 'a' },
        { name: 'Belém Tower', day: 1, destinationId: 'a' },
        { name: 'Someday', day: null, destinationId: 'a' },
        { name: 'Ribeira', day: 5, destinationId: null },
      ],
      [
        { stopId: 'a', name: 'Alfama' },
        { stopId: 'b', name: 'Livraria Lello' },
      ],
      null,
    );
    expect(startDate).toBe('2027-03-14');
    expect(stops.map((item) => item.places)).toEqual([
      ['Belém Tower', 'Alfama'],
      ['Ribeira', 'Livraria Lello'],
    ]);
  });

  it('puts the photos in the route’s order, with a hole where there is none', () => {
    const photo = { url: 'x' };
    const photos = { stops: [{ stopId: 'b', photo, places: [] }] } as unknown as TripPhotos;
    expect(photosInOrder(photos, route)).toEqual([null, photo]);
    expect(photosInOrder(null, route)).toEqual([null, null]);
  });
});

describe('the trailer of a public link', () => {
  const shared: SharedTrip = {
    title: 'Portugal',
    locale: 'en',
    startMonth: '2027-03',
    totalNights: 6,
    stops: [
      { name: 'Lisbon', countryCode: 'PT', nights: 3, latitude: 38.7, longitude: -9.1 },
      { name: 'Porto', countryCode: 'PT', nights: 2, latitude: 41.2, longitude: -8.6 },
      { name: 'Lisbon', countryCode: 'PT', nights: 1, latitude: 38.7, longitude: -9.1 },
    ],
    savings: { status: 'saving', progressBasisPoints: 2500, readyMonth: '2027-01' },
    amounts: null,
    days: null,
  };

  it('shows no place, no exact date and no savings when the link does not', () => {
    const trailer = trailerOfSharedTrip(shared);
    expect(trailer.stops.flatMap((item) => item.places)).toEqual([]);
    expect(trailer).not.toHaveProperty('startDate');
    expect(trailer.startMonth).toBe('2027-03');
  });

  it('tells two stays in the same city apart by the day', () => {
    const place = (name: string) => ({ name, stop: 'Lisbon', minutes: 60 });
    const { stops } = trailerOfSharedTrip({
      ...shared,
      days: [
        { day: 1, places: [place('Belém Tower')] },
        { day: 7, places: [place('Time Out Market')] },
      ],
    });
    expect(stops.map((item) => item.places)).toEqual([['Belém Tower'], [], ['Time Out Market']]);
  });
});
