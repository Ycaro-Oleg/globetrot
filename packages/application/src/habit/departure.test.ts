import { describe, expect, it } from 'vitest';
import { createApplication, type Actor, type UserRecord } from '../index';
import { createFakePorts } from '../testing';

const ana: UserRecord = {
  id: 'u-ana',
  email: 'ana@example.com',
  name: 'Ana',
  emailVerified: true,
};
const bruno: UserRecord = { ...ana, id: 'u-bruno', email: 'bruno@example.com', name: 'Bruno' };
const as = (who: UserRecord): Actor => ({ kind: 'user', userId: who.id });

async function setup(startDate: string | null = '2027-06-01') {
  const fake = createFakePorts({ users: [ana, bruno], now: new Date('2026-12-02T12:00:00.000Z') });
  fake.state.signedUpAt.set(ana.id, new Date('2026-12-01T12:00:00.000Z'));
  const app = createApplication(fake.ports);
  const trip = await app.createTrip.execute(as(ana), {
    title: 'São Paulo',
    currency: 'BRL',
    ...(startDate ? { startDate } : {}),
  });
  return { ...fake, app, trip };
}

describe('the plan until departure (ADR-0044)', () => {
  it('waits for a first day', async () => {
    const { app, trip } = await setup(null);
    expect(await app.getDeparture.execute(as(ana), { tripId: trip.id })).toEqual({
      startDate: null,
      steps: [],
      total: 0,
      locked: 0,
    });
  });

  it('marks a step as done and back', async () => {
    const { app, trip } = await setup();
    const done = await app.setDepartureStep.execute(as(ana), {
      tripId: trip.id,
      step: 'flights',
      done: true,
    });
    expect(done.steps.find((step) => step.key === 'flights')).toMatchObject({
      dueOn: '2027-03-18',
      done: true,
    });
    const undone = await app.setDepartureStep.execute(as(ana), {
      tripId: trip.id,
      step: 'flights',
      done: false,
    });
    expect(undone.steps.some((step) => step.done)).toBe(false);
  });

  it('shows everything in the free week, then the next step and how many wait for a pass', async () => {
    const { app, trip, setNow } = await setup();
    const week = await app.getDeparture.execute(as(ana), { tripId: trip.id });
    expect(week).toMatchObject({ locked: 0, total: week.steps.length });
    setNow(new Date('2026-12-20T12:00:00.000Z'));
    const free = await app.getDeparture.execute(as(ana), { tripId: trip.id });
    expect(free.steps).toHaveLength(1);
    expect(free.locked).toBe(free.total - 1);
  });

  it('is not for people outside the trip', async () => {
    const { app, trip } = await setup();
    await expect(app.getDeparture.execute(as(bruno), { tripId: trip.id })).rejects.toThrow();
    await expect(
      app.setDepartureStep.execute(as(bruno), { tripId: trip.id, step: 'flights', done: true }),
    ).rejects.toThrow();
  });
});
