// Readiness stamps are recorded the day they are first earned, whichever change earned them, and never taken back
// (business rules, "Readiness milestones"): what the lists and the trip's page read keeps them, with that day.
import { describe, expect, it } from 'vitest';
import { createApplication, type Actor, type UserRecord } from '../index';
import { createFakePorts } from '../testing';

const ana: UserRecord = { id: 'u-ana', email: 'ana@example.com', name: 'Ana', emailVerified: true };
const as = (user: UserRecord): Actor => ({ kind: 'user', userId: user.id });

const DAY_ONE = new Date('2026-11-07T12:00:00.000Z');
const LATER = new Date('2026-11-30T12:00:00.000Z');

const stop = (name: string, nights: number) => ({
  placeKey: `t:${name}`,
  name,
  countryCode: 'JP',
  latitude: 35,
  longitude: 135,
  nights,
});
const FLIGHTS = {
  description: 'Flights to Tokyo',
  category: 'flights',
  status: 'estimate',
  amount: '1000.00',
  currency: 'USD',
} as const;

async function setup() {
  const fake = createFakePorts({ users: [ana], now: DAY_ONE });
  const app = createApplication(fake.ports);
  const trip = await app.createTrip.execute(as(ana), { title: 'Japan 2027', startDate: null });
  const read = () => app.getChecklist.execute(as(ana), { tripId: trip.id });
  return { ...fake, app, trip, read };
}

describe('readiness stamps are never taken back', () => {
  it('keeps the lists’ stamps, with their first day, when an item is unticked, added or removed', async () => {
    const { app, trip, read, setNow } = await setup();
    const added = await app.addChecklistItems.execute(as(ana), {
      tripId: trip.id,
      items: [{ group: 'documents', label: 'Passport' }],
    });
    const passport = added.items[0]!.id;
    const earned = await app.updateChecklistItem.execute(as(ana), {
      tripId: trip.id,
      itemId: passport,
      done: true,
    });
    expect(earned.earnedOn).toMatchObject({ docs: '2026-11-07', check: '2026-11-07' });

    setNow(LATER);
    const unticked = await app.updateChecklistItem.execute(as(ana), {
      tripId: trip.id,
      itemId: passport,
      done: false,
    });
    expect(unticked.readiness).toMatchObject({ docs: true, check: true });
    expect(unticked.firstTime).toEqual([]);
    const more = await app.addChecklistItems.execute(as(ana), {
      tripId: trip.id,
      items: [{ group: 'packing', label: 'Umbrella' }],
    });
    expect(more.readiness).toMatchObject({ docs: true, check: true });
    await app.deleteChecklistItem.execute(as(ana), { tripId: trip.id, itemId: passport });

    const now = await read();
    expect(now.readiness).toMatchObject({ docs: true, check: true, ready: false });
    expect(now.earnedOn).toMatchObject({ docs: '2026-11-07', check: '2026-11-07', ready: null });
  });

  it('keeps the stamps the route and a cost earned after the stops and the cost are removed', async () => {
    const { app, trip, read, setNow } = await setup();
    // No list is touched: the board and the budget record the stamps they earn themselves.
    await app.replaceDestinations.execute(as(ana), {
      tripId: trip.id,
      destinations: [stop('Tokyo', 3), stop('Kyoto', 2)],
    });
    const flights = await app.createExpense.execute(as(ana), { tripId: trip.id, ...FLIGHTS });

    setNow(LATER);
    await app.replaceDestinations.execute(as(ana), { tripId: trip.id, destinations: [] });
    await app.deleteExpense.execute(as(ana), { tripId: trip.id, expenseId: flights.id });

    const now = await read();
    expect(now.readiness).toEqual({
      dest: true,
      route: true,
      budget: true,
      saved: false,
      docs: false,
      stays: false,
      itin: false,
      check: false,
      ready: false,
    });
    expect(now.earnedOn).toMatchObject({
      dest: '2026-11-07',
      route: '2026-11-07',
      budget: '2026-11-07',
      saved: null,
    });
  });

  it('keeps "10% saved" when the savings or a check-in go back down, dated the day it was earned', async () => {
    const { app, trip, read, setNow } = await setup();
    await app.createExpense.execute(as(ana), { tripId: trip.id, ...FLIGHTS });
    expect((await read()).readiness.saved).toBe(false);

    setNow(LATER);
    await app.updateSavings.execute(as(ana), { tripId: trip.id, saved: '100' });
    await app.updateSavings.execute(as(ana), { tripId: trip.id, saved: '0' });
    let now = await read();
    expect(now.readiness.saved).toBe(true);
    expect(now.earnedOn).toMatchObject({ budget: '2026-11-07', saved: '2026-11-30' });

    // The same through the weekly check-in, on another trip: checking in again that week with 0 undoes the money.
    const other = await app.createTrip.execute(as(ana), { title: 'Peru', startDate: null });
    await app.createExpense.execute(as(ana), { tripId: other.id, ...FLIGHTS });
    await app.checkIn.execute(as(ana), { tripId: other.id, amount: '150' });
    await app.checkIn.execute(as(ana), { tripId: other.id, amount: '0' });
    now = await app.getChecklist.execute(as(ana), { tripId: other.id });
    expect(now.readiness.saved).toBe(true);
    expect(now.earnedOn.saved).toBe('2026-11-30');
  });

  it('keeps "every day has a plan" when its place goes back to "No day"', async () => {
    const { app, trip, read } = await setup();
    await app.replaceDestinations.execute(as(ana), {
      tripId: trip.id,
      destinations: [stop('Tokyo', 1)],
    });
    const plan = await app.addDayPlace.execute(as(ana), {
      tripId: trip.id,
      name: 'Senso-ji',
      minutes: 90,
    });
    const placeId = plan.places[0]!.id;
    await app.moveDayPlace.execute(as(ana), { tripId: trip.id, placeId, day: 1 });
    await app.moveDayPlace.execute(as(ana), { tripId: trip.id, placeId, day: null });
    const now = await read();
    expect(now.readiness.itin).toBe(true);
    expect(now.earnedOn.itin).toBe('2026-11-07');
  });

  it('keeps a stamp a Pip proposal earned after it is undone: undo puts the plan back, not the stamps', async () => {
    const { app, trip, read, ai } = await setup();
    ai.next = JSON.stringify({
      summary: 'Two stops and a first estimate.',
      changes: [
        {
          kind: 'addStop',
          name: 'Tokyo',
          countryCode: 'JP',
          latitude: 35.68,
          longitude: 139.69,
          nights: 3,
        },
        {
          kind: 'addStop',
          name: 'Kyoto',
          countryCode: 'JP',
          latitude: 35.01,
          longitude: 135.77,
          nights: 2,
        },
        { kind: 'addExpense', category: 'food', description: 'Meals (estimate)', amount: '300' },
      ],
    });
    const proposal = await app.askPip.execute(as(ana), { tripId: trip.id, request: 'Plan Japan' });
    await app.applyProposal.execute(as(ana), { proposalId: proposal.id, include: [0, 1, 2] });
    await app.undoProposal.execute(as(ana), { proposalId: proposal.id });
    expect((await app.listDestinations.execute(as(ana), { tripId: trip.id })).destinations).toEqual(
      [],
    );
    expect((await read()).readiness).toMatchObject({ dest: true, route: true, budget: true });
  });

  it('shows a milestone met before it was on record as earned, and only a change records it', async () => {
    const { app, trip, read, ports, state, setNow } = await setup();
    await storeRouteDirectly(ports, trip.id, ['Lisbon']);
    const before = await read();
    expect(before.readiness.dest).toBe(true);
    expect(before.earnedOn.dest).toBeNull();
    // Reading never writes.
    expect(state.stamps.size).toBe(0);

    setNow(LATER);
    await app.createExpense.execute(as(ana), { tripId: trip.id, ...FLIGHTS });
    expect((await read()).earnedOn).toMatchObject({ dest: '2026-11-30', budget: '2026-11-30' });
  });

  it('keeps a milestone met but never recorded when the change that breaks it is the first change', async () => {
    const { app, trip, read, ports, state, setNow } = await setup();
    await storeRouteDirectly(ports, trip.id, ['Lisbon', 'Porto']);
    expect(state.stamps.size).toBe(0);

    setNow(LATER);
    // The very first change removes every stop: the stamps the trip met before it are recorded with its day.
    await app.replaceDestinations.execute(as(ana), { tripId: trip.id, destinations: [] });
    const now = await read();
    expect(now.readiness).toMatchObject({ dest: true, route: true });
    expect(now.earnedOn).toMatchObject({ dest: '2026-11-30', route: '2026-11-30' });
  });

  it('keeps a list stamp met but never recorded, without celebrating it, when an item is unticked', async () => {
    const { app, trip, read, ports } = await setup();
    const [item] = await ports.unitOfWork.run((tx) =>
      tx.checklist.insertMany([
        {
          id: '0193c0a8-7b1e-7c4a-9e2f-3d5a6b7c8e01',
          tripId: trip.id,
          group: 'documents',
          label: 'Passport',
          done: true,
          createdAt: DAY_ONE,
        },
      ]),
    );
    const unticked = await app.updateChecklistItem.execute(as(ana), {
      tripId: trip.id,
      itemId: item!.id,
      done: false,
    });
    expect(unticked.readiness).toMatchObject({ docs: true, check: true });
    // Met before the change, so not earned by it: nothing to celebrate.
    expect(unticked.firstTime).toEqual([]);
    expect((await read()).earnedOn).toMatchObject({ docs: '2026-11-07', check: '2026-11-07' });
  });
});

/** Stores stops straight into storage, past the commands: a trip from before every change recorded its stamps. */
async function storeRouteDirectly(
  ports: Awaited<ReturnType<typeof setup>>['ports'],
  tripId: string,
  names: readonly string[],
) {
  await ports.unitOfWork.run((tx) =>
    tx.destinations.replaceForTrip(
      tripId,
      names.map((name, index) => ({
        id: `0193c0a8-7b1e-7c4a-9e2f-3d5a6b7c8d0${index + 1}`,
        ...stop(name, 2),
        region: null,
        note: null,
        legMode: null,
        visited: false,
        spotRoute: false,
        spots: [],
        todos: [],
        photos: [],
      })),
      DAY_ONE,
    ),
  );
}
