import {
  estimatePlan,
  homeCity,
  suggestPlan,
  toCurrencyCode,
  toDecimalString,
} from '@globetrot/domain';
import { describe, expect, it } from 'vitest';
import { createApplication, NotFoundError, type Actor, type UserRecord } from '../index';
import { createFakePorts } from '../testing';
import { createTripFromSuggestionFields } from './suggestion';

const ana: UserRecord = { id: 'u-ana', email: 'ana@example.com', name: 'Ana', emailVerified: true };
const bruno: UserRecord = {
  id: 'u-bruno',
  email: 'b@example.com',
  name: 'Bruno',
  emailVerified: true,
};
const as = (user: UserRecord): Actor => ({ kind: 'user', userId: user.id });

function setup() {
  const fake = createFakePorts({ users: [ana, bruno], now: new Date('2026-11-27T12:00:00.000Z') });
  return { ...fake, app: createApplication(fake.ports) };
}

const japan = {
  destination: 'japan',
  likes: ['adrenaline' as const, 'food' as const],
  days: 12,
  comfort: 'budget' as const,
};

describe('a trip from the landing’s suggested plan', () => {
  it('copies the plan’s stops, nights, legs and places, in Portuguese for a pt-BR visitor', async () => {
    const { app } = setup();
    const trip = await app.createTripFromSuggestion.execute(as(ana), {
      ...japan,
      currency: 'USD',
      locale: 'pt-BR',
    });
    expect(trip).toMatchObject({ title: 'Japão', currency: 'USD' });
    const plan = suggestPlan(japan)!;
    const { destinations } = await app.listDestinations.execute(as(ana), { tripId: trip.id });
    expect(destinations.map((stop) => [stop.name, stop.nights])).toEqual(
      plan.stops.map((stop) => [stop.stop.namePt, stop.nights]),
    );
    expect(destinations.map((stop) => stop.legMode)).toEqual(
      plan.stops.map((stop) => stop.next?.mode ?? null),
    );
    const tokyo = destinations[0]!;
    expect(tokyo.spots.map((spot) => spot.name)).toContain('Drift na pista de Ebisu (bate-volta)');
    // The drift day trip is in Fukushima, far from Tokyo: no A→B→C route there.
    expect(tokyo.spotRoute).toBe(false);
    await expect(app.getTrip.execute(as(bruno), { id: trip.id })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('puts the plan’s sights on the days, each at its stop, and leaves the last day to the person', async () => {
    const { app } = setup();
    const trip = await app.createTripFromSuggestion.execute(as(ana), {
      destination: 'sao-paulo',
      likes: [],
      days: 5,
      comfort: 'budget',
      currency: 'BRL',
      locale: 'pt-BR',
    });
    const { destinations } = await app.listDestinations.execute(as(ana), { tripId: trip.id });
    const { places } = await app.listDayPlaces.execute(as(ana), { tripId: trip.id });
    expect(places.map((place) => place.name).sort()).toEqual(
      destinations.flatMap((stop) => stop.spots.map((spot) => spot.name)).sort(),
    );
    expect(new Set(places.map((place) => place.day))).toEqual(new Set([1, 2, 3]));
    expect(places.every((place) => place.destinationId === destinations[0]!.id)).toBe(true);
    // "Every day has a plan" is still the person's to earn.
    expect(trip.stampsEarned).not.toContain('itin');

    // Asking again changes nothing, and another person cannot ask.
    const again = await app.planMapSpots.execute(as(ana), { tripId: trip.id });
    expect(again.places).toEqual(places);
    await expect(app.planMapSpots.execute(as(bruno), { tripId: trip.id })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('lays the spots out again for a trip whose day plan is empty', async () => {
    const { app } = setup();
    const trip = await app.createTripFromSuggestion.execute(as(ana), { ...japan, currency: 'USD' });
    const { places } = await app.listDayPlaces.execute(as(ana), { tripId: trip.id });
    for (const place of places) {
      await app.removeDayPlace.execute(as(ana), { tripId: trip.id, placeId: place.id });
    }
    const plan = await app.planMapSpots.execute(as(ana), { tripId: trip.id });
    expect(plan.places.map(({ name, day }) => [name, day])).toEqual(
      places.map(({ name, day }) => [name, day]),
    );
  });

  it('adds the flight to the estimate when the person said where they leave from', async () => {
    const { app } = setup();
    const trip = await app.createTripFromSuggestion.execute(as(ana), {
      ...japan,
      currency: 'USD',
      origin: 'fortaleza',
    });
    const { expenses } = await app.listExpenses.execute(as(ana), { tripId: trip.id });
    const total = estimatePlan(suggestPlan(japan)!, homeCity('fortaleza'), toCurrencyCode('USD'))!;
    expect(total.withoutTravel).toBe(false);
    expect(expenses.find((expense) => expense.guess)?.original).toMatchObject({
      amount: toDecimalString(total.middle),
    });
  });

  it('keeps the plan’s estimate as the trip’s guess and the monthly amount as its savings', async () => {
    const { app } = setup();
    const trip = await app.createTripFromSuggestion.execute(as(ana), {
      ...japan,
      currency: 'USD',
      monthly: '300',
    });
    const budget = await app.getBudget.execute(as(ana), { tripId: trip.id });
    const { expenses } = await app.listExpenses.execute(as(ana), { tripId: trip.id });
    const plan = suggestPlan(japan)!;
    const guess = expenses.find((expense) => expense.guess)!;
    expect(guess.status).toBe('estimate');
    expect(guess.original).toEqual({
      amount: `${plan.estimate.middle.amountMinor / 100n}.00`,
      currency: 'USD',
    });
    expect(budget.savings.monthly).toEqual({ amount: '300.00', currency: 'USD' });
  });

  it('keeps the estimate in reais when the trip is in reais', async () => {
    const { app } = setup();
    const trip = await app.createTripFromSuggestion.execute(as(ana), {
      ...japan,
      currency: 'BRL',
      monthly: '1500',
    });
    expect(trip.currency).toBe('BRL');
    const { expenses } = await app.listExpenses.execute(as(ana), { tripId: trip.id });
    const guess = expenses.find((expense) => expense.guess)!;
    const total = estimatePlan(suggestPlan(japan)!, null, toCurrencyCode('BRL'))!;
    expect(guess.original).toEqual({ amount: toDecimalString(total.middle), currency: 'BRL' });
    expect(guess.fx).toBeNull();
  });

  it('refuses an unknown destination or currency and replays a retry with the same key', async () => {
    const { app, state } = setup();
    expect(
      createTripFromSuggestionFields.safeParse({ ...japan, destination: 'mars', currency: 'USD' })
        .success,
    ).toBe(false);
    expect(createTripFromSuggestionFields.safeParse({ ...japan, currency: 'XYZ' }).success).toBe(
      false,
    );
    const first = await app.createTripFromSuggestion.execute(as(ana), {
      ...japan,
      currency: 'USD',
      idempotencyKey: 'plan-japan-00001',
    });
    const again = await app.createTripFromSuggestion.execute(as(ana), {
      ...japan,
      currency: 'USD',
      idempotencyKey: 'plan-japan-00001',
    });
    expect(again.id).toBe(first.id);
    expect((await app.listTrips.execute(as(ana), {})).trips).toHaveLength(1);
    const created = state.audit.filter((entry) => entry.action === 'trip.create');
    expect(created).toHaveLength(1);
    expect(created[0]?.metadata).toEqual({ fromSuggestion: 'japan', days: 12 });
  });
});
