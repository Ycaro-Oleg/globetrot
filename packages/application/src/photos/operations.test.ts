import { describe, expect, it } from 'vitest';
import { createApplication, type Actor, type UserRecord } from '../index';
import type { NotablePlace, PlacePhoto } from '../ports';
import { createFakePorts } from '../testing';
import { countryNameEn, mainCountry } from './operations';

const ana: UserRecord = { id: 'u-ana', email: 'ana@example.com', name: 'Ana', emailVerified: true };
const leo: UserRecord = { id: 'u-leo', email: 'leo@example.com', name: 'Leo', emailVerified: true };
const as = (who: UserRecord): Actor => ({ kind: 'user', userId: who.id });

const photo = (name: string, source: PlacePhoto['source'] = 'pexels'): PlacePhoto => ({
  url: `https://img.example/${name}-big.jpg`,
  thumbUrl: `https://img.example/${name}.jpg`,
  width: 1920,
  height: 1280,
  alt: name,
  color: '#336699',
  credit: 'Someone',
  source,
  pageUrl: `https://img.example/${name}`,
  license: source === 'wikimedia' ? 'CC BY-SA 4.0' : null,
});
const notable = (name: string, latitude = 38.7, longitude = -9.1): NotablePlace => ({
  name,
  latitude,
  longitude,
  url: `https://en.wikipedia.org/wiki/${name}`,
  photo: photo(name, 'wikimedia'),
});

type Stop = {
  placeKey: string;
  name: string;
  countryCode: string;
  nights: number;
  latitude: number;
};

async function setup(stops: Stop[]) {
  const fake = createFakePorts({ users: [ana, leo] });
  const app = createApplication(fake.ports);
  const trip = await app.createTrip.execute(as(ana), { title: 'Trip', startDate: null });
  const { destinations } = await app.replaceDestinations.execute(as(ana), {
    tripId: trip.id,
    destinations: stops.map((stop) => ({ ...stop, longitude: -9.1 })),
  });
  return { ...fake, app, trip, destinations };
}

const lisbon: Stop = {
  placeKey: 'geoapify:lx',
  name: 'Lisbon',
  countryCode: 'PT',
  nights: 3,
  latitude: 38.7,
};
const sintra: Stop = {
  placeKey: 'geoapify:si',
  name: 'Sintra',
  countryCode: 'PT',
  nights: 0,
  latitude: 38.8,
};

describe('trip photos', () => {
  it('picks the country with the most nights, a day trip counting one', () => {
    expect(
      mainCountry([
        { countryCode: 'ES', nights: 2 },
        { countryCode: 'PT', nights: 1 },
        { countryCode: 'PT', nights: 0 },
        { countryCode: null, nights: 9 },
      ]),
    ).toBe('ES');
    expect(
      mainCountry([
        { countryCode: 'PT', nights: 1 },
        { countryCode: 'ES', nights: 1 },
      ]),
    ).toBe('PT');
    expect(mainCountry([])).toBeNull();
    expect(countryNameEn('kg')).toBe('Kyrgyzstan');
    expect(countryNameEn(null)).toBeNull();
  });

  it('covers the trip with its main country, a photo per stop and notable places near each', async () => {
    const { app, trip, destinations, photos } = await setup([lisbon, sintra]);
    photos.stock = (query) =>
      query === 'Portugal'
        ? ['tram', 'porto', 'algarve'].map((name) => photo(name))
        : [photo(`city-${query}`)];
    photos.notable = (point) =>
      point.latitude > 38.75
        ? [notable('Pena Palace', 38.79), notable('Moorish Castle', 38.79)]
        : [notable('Belém Tower'), notable('Pena Palace')];

    const result = await app.tripPhotos.execute(as(ana), { tripId: trip.id, language: 'en' });
    expect(result.countryCode).toBe('PT');
    expect(result.cover?.alt).toBe('tram');
    expect(result.gallery.map((item) => item.alt)).toEqual(['porto', 'algarve']);
    expect(photos.queries).toEqual(
      expect.arrayContaining(['Portugal', 'Lisbon Portugal', 'Sintra Portugal']),
    );
    expect(result.stops).toHaveLength(2);
    expect(result.stops[0]).toMatchObject({
      stopId: destinations[0]!.id,
      photo: { alt: 'city-Lisbon Portugal' },
    });
    // A place shows once, near the first stop that has it.
    expect(result.stops[0]!.places.map((place) => place.name)).toEqual([
      'Belém Tower',
      'Pena Palace',
    ]);
    expect(result.stops[1]!.places.map((place) => place.name)).toEqual(['Moorish Castle']);
  });

  it('leaves out places already planned, and works without stock photos', async () => {
    const { app, trip, destinations, photos } = await setup([lisbon]);
    await app.addDayPlace.execute(as(ana), {
      tripId: trip.id,
      name: 'Belem tower',
      destinationId: destinations[0]!.id,
      minutes: 60,
    });
    photos.notable = () => [notable('Belém Tower'), notable('Jerónimos Monastery')];

    const result = await app.tripPhotos.execute(as(ana), { tripId: trip.id, language: 'en' });
    // No stock photos: the cover and the stop's photo are the most notable place there, planned or not.
    expect(result.cover?.alt).toBe('Belém Tower');
    expect(result.gallery).toEqual([]);
    expect(result.stops[0]!.photo?.alt).toBe('Belém Tower');
    expect(result.stops[0]!.places.map((place) => place.name)).toEqual(['Jerónimos Monastery']);
  });

  it('answers with nothing to show when every provider is down', async () => {
    const { app, trip } = await setup([lisbon]);
    expect(await app.tripPhotos.execute(as(ana), { tripId: trip.id, language: 'pt-BR' })).toEqual({
      cover: null,
      countryCode: 'PT',
      gallery: [],
      stops: [{ stopId: expect.any(String), photo: null, places: [] }],
    });
  });

  it('is for the trip’s members only', async () => {
    const { app, trip } = await setup([lisbon]);
    await expect(
      app.tripPhotos.execute(as(leo), { tripId: trip.id, language: 'en' }),
    ).rejects.toThrow();
  });
});
