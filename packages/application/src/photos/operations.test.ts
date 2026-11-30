import { describe, expect, it } from 'vitest';
import { createApplication, type Actor, type UserRecord } from '../index';
import type { NotablePlace, PlacePhoto } from '../ports';
import { createFakePorts } from '../testing';
import { countryNameEn, mainCountry, mostBeautiful } from './operations';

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
const notable = (
  name: string,
  latitude = 38.7,
  kind: NotablePlace['kind'] = 'monument',
  size: { width: number; height: number } = { width: 1920, height: 1280 },
): NotablePlace => ({
  name,
  latitude,
  longitude: -9.1,
  url: `https://en.wikipedia.org/wiki/${name}`,
  kind,
  photo: { ...photo(name, 'wikimedia'), ...size },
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
      query === 'Portugal landscape'
        ? ['tram', 'porto', 'algarve'].map((name) => photo(name))
        : [photo(`city-${query}`)];
    photos.notable = (point) =>
      point.latitude > 38.75
        ? [notable('Pena Palace', 38.79), notable('Moorish Castle', 38.79)]
        : [notable('Belém Tower'), notable('Pena Palace')];

    const result = await app.tripPhotos.execute(as(ana), { tripId: trip.id, language: 'en' });
    expect(result.countryCode).toBe('PT');
    expect(result.cover?.alt).toBe('tram');
    // Stock photos make the gallery, with no place of their own: the stops keep all their places.
    expect(result.gallery.map((item) => [item.photo.alt, item.place])).toEqual([
      ['porto', null],
      ['algarve', null],
    ]);
    expect(photos.queries).toEqual(
      expect.arrayContaining(['Portugal landscape', 'Lisbon Portugal', 'Sintra Portugal']),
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
    // No stock photos: the cover and the stop's photo are the most beautiful place there, planned or not.
    expect(result.cover?.alt).toBe('Belém Tower');
    expect(result.gallery).toEqual([]);
    expect(result.stops[0]!.photo?.alt).toBe('Belém Tower');
    expect(result.stops[0]!.places.map((place) => place.name)).toEqual(['Jerónimos Monastery']);
  });

  it('covers the trip with nature first, then a historic monument, in a wide and big photo', () => {
    const museum = notable('History museum', 42.87, 'other');
    const castle = notable('Burana Tower', 42.75, 'monument');
    const lake = notable('Song-Kul', 41.85, 'nature');
    const tallLake = notable('Ala-Kul', 42.4, 'nature', { width: 900, height: 1400 });
    const smallLake = notable('Kol-Ukok', 42.0, 'nature', { width: 800, height: 500 });
    expect(mostBeautiful([museum, castle, lake])?.name).toBe('Song-Kul');
    expect(mostBeautiful([museum, castle])?.name).toBe('Burana Tower');
    // A portrait photo does not make a banner, and a big one beats a small one of the same kind.
    expect(mostBeautiful([tallLake, castle])?.name).toBe('Burana Tower');
    expect(mostBeautiful([smallLake, lake])?.name).toBe('Song-Kul');
    expect(mostBeautiful([])).toBeNull();
  });

  it('picks the cover among every stop of the main country, not only the one with the most nights', async () => {
    const bishkek: Stop = {
      placeKey: 'geoapify:fr',
      name: 'Bishkek',
      countryCode: 'KG',
      nights: 4,
      latitude: 42.87,
    };
    const karakol: Stop = {
      ...bishkek,
      placeKey: 'geoapify:ka',
      name: 'Karakol',
      nights: 2,
      latitude: 42.49,
    };
    const { app, trip, photos } = await setup([bishkek, karakol]);
    photos.notable = (point) =>
      point.latitude > 42.8
        ? [notable('Historical Museum', 42.87, 'other'), notable('Ala-Too Square', 42.87, 'other')]
        : [notable('Jeti-Oguz Rocks', 42.3, 'nature')];
    const result = await app.tripPhotos.execute(as(ana), { tripId: trip.id, language: 'en' });
    expect(result.cover?.alt).toBe('Jeti-Oguz Rocks');
  });

  it('without stock photos, makes the gallery from the most beautiful places, taking turns between stops', async () => {
    const { app, trip, destinations, photos } = await setup([lisbon, sintra]);
    await app.addDayPlace.execute(as(ana), {
      tripId: trip.id,
      name: 'Jerónimos Monastery',
      destinationId: destinations[0]!.id,
      minutes: 60,
    });
    photos.notable = (point) =>
      point.latitude > 38.75
        ? [
            notable('Pena Palace', 38.79),
            notable('Sintra Mountains', 38.78, 'nature'),
            notable('Moorish Castle', 38.79),
            notable('Sintra Museum', 38.8, 'other'),
          ]
        : [
            notable('Belém Tower'),
            notable('Jerónimos Monastery'),
            notable('Tagus Estuary', 38.7, 'nature', { width: 900, height: 1300 }),
            notable('São Jorge Castle'),
          ];
    const result = await app.tripPhotos.execute(as(ana), { tripId: trip.id, language: 'en' });
    // The cover is the most beautiful of all: the wide nature photo (the tall one does not count).
    expect(result.cover?.alt).toBe('Sintra Mountains');
    // Then nature and monuments, a turn each between the stops: not the cover, not what is planned, not the
    // tall photo, not the museum.
    expect(result.gallery.map((item) => [item.place?.name, item.place?.stopId])).toEqual([
      ['Belém Tower', destinations[0]!.id],
      ['Pena Palace', destinations[1]!.id],
      ['São Jorge Castle', destinations[0]!.id],
      ['Moorish Castle', destinations[1]!.id],
    ]);
    // The gallery's places leave the stops' lists; the cover's place and the rest stay there.
    expect(result.stops[0]!.places.map((place) => place.name)).toEqual(['Tagus Estuary']);
    expect(result.stops[1]!.places.map((place) => place.name)).toEqual([
      'Sintra Mountains',
      'Sintra Museum',
    ]);
  });

  it('makes no gallery from fewer than three beautiful places', async () => {
    const { app, trip, photos } = await setup([lisbon]);
    photos.notable = () => [
      notable('Belém Tower'),
      notable('Lisbon Oceanarium', 38.76, 'other'),
      notable('São Jorge Castle'),
    ];
    const result = await app.tripPhotos.execute(as(ana), { tripId: trip.id, language: 'en' });
    // The cover takes Belém Tower; São Jorge alone is not a gallery.
    expect(result.gallery).toEqual([]);
    expect(result.stops[0]!.places.map((place) => place.name)).toEqual([
      'Belém Tower',
      'Lisbon Oceanarium',
      'São Jorge Castle',
    ]);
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
