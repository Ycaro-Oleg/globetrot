import { describe, expect, it } from 'vitest';
import {
  createApplication,
  createSharedTrips,
  NotFoundError,
  type Actor,
  type UserRecord,
} from '../index';
import { createFakePorts } from '../testing';

const ana: UserRecord = {
  id: 'u-ana',
  email: 'ana@example.com',
  name: 'Ana Secret',
  emailVerified: true,
};
const leo: UserRecord = { id: 'u-leo', email: 'leo@example.com', name: 'Leo', emailVerified: true };
const as = (who: UserRecord): Actor => ({ kind: 'user', userId: who.id });
const stop = (name: string, nights: number) => ({
  placeKey: `t:${name}`,
  name,
  countryCode: 'PT',
  latitude: 38.7,
  longitude: -9.1,
  nights,
});

async function setup() {
  const fake = createFakePorts({ users: [ana, leo] });
  const app = createApplication(fake.ports);
  const shared = createSharedTrips(fake.ports);
  const trip = await app.createTrip.execute(as(ana), {
    title: 'Portugal',
    startDate: '2027-03-14',
  });
  await app.replaceDestinations.execute(as(ana), {
    tripId: trip.id,
    destinations: [stop('Lisbon', 4), stop('Porto', 3)],
  });
  await app.createExpense.execute(as(ana), {
    tripId: trip.id,
    category: 'flights',
    status: 'estimate',
    description: 'Flights',
    amount: '1000.00',
    currency: 'USD',
  });
  await app.updateSavings.execute(as(ana), { tripId: trip.id, saved: '250.00', monthly: '250.00' });
  return { ...fake, app, shared, trip };
}

describe('the shared page language', () => {
  it('is the owner’s language, so the social card matches the title they wrote', async () => {
    const { app, shared, trip } = await setup();
    await app.updatePreferences.execute(as(ana), { locale: 'pt-BR' });
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id, showAmounts: false });
    expect((await shared.view(slug!))?.locale).toBe('pt-BR');
  });
});

describe('sharing a trip', () => {
  it('shows the route, the month only and the answer, never the name, and amounts only when chosen', async () => {
    const { app, shared, trip } = await setup();
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    const page = await shared.view(slug!);
    expect(page).toMatchObject({
      title: 'Portugal',
      // No saved preferences yet: the owner's language falls back to the default.
      locale: 'en',
      startMonth: '2027-03',
      totalNights: 7,
      stops: [
        { name: 'Lisbon', nights: 4 },
        { name: 'Porto', nights: 3 },
      ],
      savings: { status: 'saving', progressBasisPoints: 2500 },
      amounts: null,
    });
    expect(JSON.stringify(page)).not.toMatch(/Ana|ana@|2027-03-14/);

    const again = await app.shareTrip.execute(as(ana), { tripId: trip.id, showAmounts: true });
    expect(again.slug).toBe(slug);
    expect((await shared.view(slug!))?.amounts).toMatchObject({
      total: { amount: '1000.00', currency: 'USD' },
      saved: { amount: '250.00' },
    });
  });

  it('shows the places of each day only when chosen, and keeps that choice when a caller leaves it out', async () => {
    const { app, shared, trip } = await setup();
    const [lisbon] = (await app.listDestinations.execute(as(ana), { tripId: trip.id }))
      .destinations;
    for (const name of ['Belém Tower', 'Jerónimos']) {
      const { places } = await app.addDayPlace.execute(as(ana), {
        tripId: trip.id,
        name,
        destinationId: lisbon!.id,
        minutes: 60,
      });
      if (name === 'Belém Tower')
        await app.moveDayPlace.execute(as(ana), {
          tripId: trip.id,
          placeId: places[0]!.id,
          day: 2,
        });
    }
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id, showPlaces: true });
    // 'Jerónimos' has no day yet: a loose idea stays out.
    expect((await shared.view(slug!))?.days).toEqual([
      { day: 2, places: [{ name: 'Belém Tower', stop: 'Lisbon', minutes: 60 }] },
    ]);
    const later = await app.shareTrip.execute(as(ana), { tripId: trip.id, showAmounts: true });
    expect(later).toMatchObject({ showAmounts: true, showPlaces: true });
    await app.shareTrip.execute(as(ana), { tripId: trip.id, showPlaces: false });
    expect((await shared.view(slug!))?.days).toBeNull();
  });

  it('stops for good when turned off, even when the account holds more trips than its plan keeps', async () => {
    const { app, shared, trip, setNow, state } = await setup();
    state.signedUpAt.set(ana.id, new Date('2026-11-07T00:00:00.000Z'));
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    await app.createTrip.execute(as(ana), { title: 'A second trip', startDate: null });
    setNow(new Date('2026-12-30T00:00:00.000Z'));
    await expect(app.shareTrip.execute(as(ana), { tripId: trip.id })).rejects.toMatchObject({
      code: 'PLAN_REQUIRED',
    });
    expect(await app.unshareTrip.execute(as(ana), { tripId: trip.id })).toEqual({
      slug: null,
      showAmounts: false,
      showPlaces: false,
    });
    expect(await shared.view(slug!)).toBeNull();
    expect(await app.getTripShare.execute(as(ana), { tripId: trip.id })).toEqual({
      slug: null,
      showAmounts: false,
      showPlaces: false,
    });
  });

  it('answers nothing for a made-up or malformed link, an archived trip, or someone else’s trip', async () => {
    const { app, shared, trip } = await setup();
    expect(await shared.view('x')).toBeNull();
    expect(await shared.view('A'.repeat(22))).toBeNull();
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    await app.archiveTrip.execute(as(ana), { id: trip.id });
    expect(await shared.view(slug!)).toBeNull();
    await expect(app.shareTrip.execute(as(leo), { tripId: trip.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('copying a shared trip', () => {
  it('copies the route and the day plan into a new private trip, never the costs or the start date', async () => {
    const { app, trip } = await setup();
    const route = (await app.listDestinations.execute(as(ana), { tripId: trip.id })).destinations;
    const plan = await app.addDayPlace.execute(as(ana), {
      tripId: trip.id,
      name: 'Belém Tower',
      destinationId: route[0]!.id,
      minutes: 90,
    });
    await app.moveDayPlace.execute(as(ana), {
      tripId: trip.id,
      placeId: plan.places[0]!.id,
      day: 2,
    });
    // A loose idea, on no day: the page leaves it out, so the copy does too.
    await app.addDayPlace.execute(as(ana), { tripId: trip.id, name: 'Maybe', minutes: 60 });
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id, showPlaces: true });

    const copy = await app.createTripFromShare.execute(as(leo), { slug: slug! });
    expect(copy).toMatchObject({ title: 'Portugal', startDate: null, visibility: 'private' });
    const stops = (await app.listDestinations.execute(as(leo), { tripId: copy.id })).destinations;
    expect(stops.map((s) => [s.name, s.nights])).toEqual([
      ['Lisbon', 4],
      ['Porto', 3],
    ]);
    const days = await app.listDayPlaces.execute(as(leo), { tripId: copy.id });
    expect(days.places).toMatchObject([
      { name: 'Belém Tower', day: 2, minutes: 90, destinationId: stops[0]!.id },
    ]);
    expect((await app.listExpenses.execute(as(leo), { tripId: copy.id })).expenses).toEqual([]);
    // The original stays Ana's and unchanged.
    expect((await app.listDayPlaces.execute(as(ana), { tripId: trip.id })).places).toHaveLength(2);
  });

  it('copies the route alone when the owner does not show the places', async () => {
    const { app, shared, trip } = await setup();
    const { places } = await app.addDayPlace.execute(as(ana), {
      tripId: trip.id,
      name: 'Belém Tower',
      minutes: 60,
    });
    await app.moveDayPlace.execute(as(ana), {
      tripId: trip.id,
      placeId: places[0]!.id,
      day: 1,
    });
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    expect((await shared.view(slug!))?.days).toBeNull();
    const copy = await app.createTripFromShare.execute(as(leo), { slug: slug! });
    expect(
      (await app.listDestinations.execute(as(leo), { tripId: copy.id })).destinations,
    ).toHaveLength(2);
    expect((await app.listDayPlaces.execute(as(leo), { tripId: copy.id })).places).toEqual([]);
  });

  it('answers not found for an unknown or switched-off link', async () => {
    const { app, trip } = await setup();
    await expect(
      app.createTripFromShare.execute(as(leo), { slug: 'a'.repeat(22) }),
    ).rejects.toThrow(NotFoundError);
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    await app.unshareTrip.execute(as(ana), { tripId: trip.id });
    await expect(app.createTripFromShare.execute(as(leo), { slug: slug! })).rejects.toThrow(
      NotFoundError,
    );
  });
});

describe('the photos of a shared trip', () => {
  const photo = (name: string) => ({
    url: `https://img.example/${name}-big.jpg`,
    thumbUrl: `https://img.example/${name}.jpg`,
    width: 1920,
    height: 1280,
    alt: name,
    color: null,
    credit: 'Someone',
    source: 'wikimedia' as const,
    pageUrl: `https://img.example/${name}`,
    license: 'CC BY-SA 4.0',
  });
  const sight = (name: string) => ({
    name,
    latitude: 38.7,
    longitude: -9.1,
    url: `https://en.wikipedia.org/wiki/${name}`,
    kind: 'monument' as const,
    photo: photo(name),
  });

  it('gives each stop its own photo, never the same one twice, and nothing about the plan', async () => {
    const { ports, app, trip } = await setup();
    const shared = createSharedTrips({
      ...ports,
      photos: { search: async () => null },
      notablePlaces: { near: async () => [sight('Tower'), sight('Bridge')] },
    });
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    expect(await shared.photos(slug!, 'en')).toEqual({ stops: [photo('Tower'), photo('Bridge')] });
  });

  it('answers a hole for a stop without a photo, and none at all past the limit', async () => {
    const { ports, app, trip } = await setup();
    const deps = {
      ...ports,
      photos: { search: async () => null },
      notablePlaces: { near: async () => [sight('Tower')] },
    };
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    expect(await createSharedTrips(deps).photos(slug!, 'pt-BR')).toEqual({
      stops: [photo('Tower'), null],
    });
    const limited = createSharedTrips({ ...deps, rateLimiter: { consume: () => false } });
    expect(await limited.photos(slug!, 'pt-BR')).toEqual({ stops: [null, null] });
  });

  it('answers nothing for an unknown, malformed or switched-off link', async () => {
    const { app, shared, trip } = await setup();
    const { slug } = await app.shareTrip.execute(as(ana), { tripId: trip.id });
    expect(await shared.photos('a'.repeat(22), 'en')).toBeNull();
    expect(await shared.photos('../etc', 'en')).toBeNull();
    await app.unshareTrip.execute(as(ana), { tripId: trip.id });
    expect(await shared.photos(slug!, 'en')).toBeNull();
  });
});
