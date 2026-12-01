// "Every night has a bed" (business rules, Readiness milestones, `stays`): each stop with nights has a stay cost on
// that stop or a spot of kind `stay`. Costs can belong to a stop; a change that earns a stamp answers it, so any
// screen can celebrate it.
import { describe, expect, it } from 'vitest';
import { createApplication, ValidationError, type Actor, type UserRecord } from '../index';
import { createFakePorts } from '../testing';

const ana: UserRecord = { id: 'u-ana', email: 'ana@example.com', name: 'Ana', emailVerified: true };
const as = (user: UserRecord): Actor => ({ kind: 'user', userId: user.id });

const stop = (
  name: string,
  nights: number,
  spots: { name: string; kind: 'stay' | 'food' }[] = [],
) => ({
  placeKey: `t:${name}`,
  name,
  countryCode: 'PT',
  latitude: 38.7,
  longitude: -9.1,
  nights,
  spots,
});
const stay = (destinationId: string | null, description = 'Hotel') =>
  ({
    description,
    category: 'stay',
    status: 'estimate',
    amount: '300.00',
    currency: 'USD',
    destinationId,
  }) as const;

async function setup() {
  const fake = createFakePorts({ users: [ana], now: new Date('2026-12-01T12:00:00.000Z') });
  const app = createApplication(fake.ports);
  const trip = await app.createTrip.execute(as(ana), { title: 'Portugal', startDate: null });
  const route = async (stops: ReturnType<typeof stop>[]) =>
    app.replaceDestinations.execute(as(ana), { tripId: trip.id, destinations: stops });
  const read = () => app.getChecklist.execute(as(ana), { tripId: trip.id });
  return { ...fake, app, trip, route, read };
}

describe('the stays stamp', () => {
  it('is earned by a stay cost on each stop with nights; a day trip needs none', async () => {
    const { app, trip, route, read } = await setup();
    const { destinations } = await route([stop('Lisbon', 3), stop('Sintra', 0), stop('Porto', 2)]);
    const [lisbon, , porto] = destinations;

    const first = await app.createExpense.execute(as(ana), {
      tripId: trip.id,
      ...stay(lisbon!.id),
    });
    expect(first.destinationId).toBe(lisbon!.id);
    expect(first.stampsEarned).not.toContain('stays');
    // A stay for the whole trip is no bed in Porto.
    await app.createExpense.execute(as(ana), { tripId: trip.id, ...stay(null, 'Hostel') });
    const missing = await read();
    expect(missing.readiness.stays).toBe(false);
    // What is missing, for the screens to name it ("Add where you sleep in Porto"); never the day trip.
    expect(missing.bedsMissing).toEqual([porto!.id]);

    const last = await app.createExpense.execute(as(ana), { tripId: trip.id, ...stay(porto!.id) });
    expect(last.stampsEarned).toEqual(['stays']);
    const done = await read();
    expect(done.readiness.stays).toBe(true);
    expect(done.bedsMissing).toEqual([]);
  });

  it('is earned by a spot of kind stay, and the route change answers it', async () => {
    const { route, read } = await setup();
    const before = await route([stop('Lisbon', 3, [{ name: 'Alfama', kind: 'food' }])]);
    expect(before.stampsEarned).toEqual(['dest']);
    const after = await route([
      stop('Lisbon', 3, [
        { name: 'Alfama', kind: 'food' },
        { name: 'Casa do Largo', kind: 'stay' },
      ]),
    ]);
    expect(after.stampsEarned).toEqual(['stays']);
    expect((await read()).earnedOn.stays).toBe('2026-12-01');
  });
});

describe('a cost on a stop', () => {
  it('must be on one of the trip’s stops', async () => {
    const { app, trip, state } = await setup();
    const error = await app.createExpense
      .execute(as(ana), { tripId: trip.id, ...stay('0193a4f0-0000-7000-8000-000000000000') })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).issues.map((issue) => issue.field)).toContain(
      'destinationId',
    );
    expect(state.expenses.size).toBe(0);
  });

  it('keeps its stop when replaced without one, and goes to the whole trip on null', async () => {
    const { app, trip, route } = await setup();
    const { destinations } = await route([stop('Lisbon', 3)]);
    const cost = await app.createExpense.execute(as(ana), {
      tripId: trip.id,
      ...stay(destinations[0]!.id),
    });
    // A replace that says nothing about the stop.
    const kept = await app.updateExpense.execute(as(ana), {
      tripId: trip.id,
      expenseId: cost.id,
      description: 'Hotel',
      category: 'stay',
      status: 'estimate',
      amount: '320.00',
      currency: 'USD',
    });
    expect(kept.destinationId).toBe(destinations[0]!.id);
    const cleared = await app.updateExpense.execute(as(ana), {
      tripId: trip.id,
      expenseId: cost.id,
      ...stay(null),
    });
    expect(cleared.destinationId).toBeNull();
  });

  it('survives the route being saved again, and becomes a cost of the whole trip when its stop leaves', async () => {
    const { app, trip, route } = await setup();
    const { destinations } = await route([stop('Lisbon', 3), stop('Porto', 2)]);
    const [lisbon, porto] = destinations;
    await app.createExpense.execute(as(ana), { tripId: trip.id, ...stay(lisbon!.id, 'Lisbon') });
    await app.createExpense.execute(as(ana), { tripId: trip.id, ...stay(porto!.id, 'Porto') });

    await route([stop('Porto', 2), stop('Lisbon', 4)]);
    const reordered = await app.listExpenses.execute(as(ana), { tripId: trip.id });
    expect(
      Object.fromEntries(reordered.expenses.map((e) => [e.description, e.destinationId])),
    ).toEqual({
      Lisbon: lisbon!.id,
      Porto: porto!.id,
    });

    await route([stop('Lisbon', 4)]);
    const after = await app.listExpenses.execute(as(ana), { tripId: trip.id });
    expect(Object.fromEntries(after.expenses.map((e) => [e.description, e.destinationId]))).toEqual(
      {
        Lisbon: lisbon!.id,
        Porto: null,
      },
    );
  });
});
