import { MAX_CONNECTIONS } from '@globetrot/domain';
import { describe, expect, it } from 'vitest';
import {
  createApplication,
  NotFoundError,
  ValidationError,
  type Actor,
  type UserRecord,
} from '../index';
import { createFakePorts } from '../testing';

const ana: UserRecord = { id: 'u-ana', email: 'ana@example.com', name: 'Ana', emailVerified: true };
const bruno: UserRecord = {
  id: 'u-bruno',
  email: 'bruno@example.com',
  name: 'Bruno',
  emailVerified: true,
};
const as = (user: UserRecord): Actor => ({ kind: 'user', userId: user.id });
const stop = (name: string, extra = {}) => ({
  placeKey: `test:${name}`,
  name,
  countryCode: 'PT',
  latitude: 39,
  longitude: -9,
  nights: 2,
  ...extra,
});

/** Lisbon (by train) → Porto → Madrid. */
async function setup() {
  const fake = createFakePorts({ users: [ana, bruno], now: new Date('2026-12-01T12:00:00.000Z') });
  const app = createApplication(fake.ports);
  const trip = await app.createTrip.execute(as(ana), { title: 'Iberia', startDate: null });
  const route = (destinations: ReturnType<typeof stop>[]) =>
    app.replaceDestinations.execute(as(ana), { tripId: trip.id, destinations });
  const { destinations } = await route([
    stop('Lisbon', { legMode: 'train' }),
    stop('Porto'),
    stop('Madrid'),
  ]);
  const [lisbon, porto, madrid] = destinations.map((d) => d.id) as [string, string, string];
  const draw = (
    connections: {
      fromStopId: string;
      toStopId: string;
      kind: 'alternate' | 'custom';
      mode?: 'train' | 'bus' | 'flight' | null;
      label?: string | null;
    }[],
    who: UserRecord = ana,
  ) => app.replaceConnections.execute(as(who), { tripId: trip.id, connections });
  const drawn = async (who: UserRecord = ana) =>
    (await app.listConnections.execute(as(who), { tripId: trip.id })).connections.filter(
      (c) => c.kind !== 'sequence',
    );
  return { ...fake, app, trip, route, lisbon, porto, madrid, draw, drawn };
}

describe('connections between stops', () => {
  it('lists the route as its sequence first, each leg with its way of travel, never stored', async () => {
    const { app, trip, lisbon, porto, madrid, state } = await setup();
    const { connections } = await app.listConnections.execute(as(ana), { tripId: trip.id });
    expect(connections).toEqual([
      {
        id: null,
        kind: 'sequence',
        fromStopId: lisbon,
        toStopId: porto,
        mode: 'train',
        label: null,
      },
      { id: null, kind: 'sequence', fromStopId: porto, toStopId: madrid, mode: null, label: null },
    ]);
    expect(state.connections.get(trip.id) ?? []).toEqual([]);
  });

  it('stores a plan B and a free link after the sequence, with a trimmed label', async () => {
    const { draw, lisbon, porto, madrid, state, trip } = await setup();
    const result = await draw([
      {
        fromStopId: lisbon,
        toStopId: porto,
        kind: 'alternate',
        mode: 'bus',
        label: '  Night bus ',
      },
      { fromStopId: madrid, toStopId: lisbon, kind: 'custom', label: '' },
    ]);
    expect(result.connections.map((c) => [c.kind, c.mode, c.label])).toEqual([
      ['sequence', 'train', null],
      ['sequence', null, null],
      ['alternate', 'bus', 'Night bus'],
      ['custom', null, null],
    ]);
    expect(result.connections[2]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(state.connections.get(trip.id)).toHaveLength(2);
    // Audited with counts only: never which stops or labels.
    expect(state.audit.at(-1)).toMatchObject({
      action: 'connection.replace',
      entityId: trip.id,
      metadata: { count: 2, alternate: 1, custom: 1 },
    });
    expect(JSON.stringify(state.audit)).not.toContain('Night bus');
  });

  it('keeps the id of a connection that stays the same, and writes nothing for the same list twice', async () => {
    const { draw, lisbon, porto, madrid, state } = await setup();
    const plan = {
      fromStopId: lisbon,
      toStopId: porto,
      kind: 'alternate' as const,
      mode: 'bus' as const,
    };
    const first = await draw([plan]);
    const audits = state.audit.length;
    const again = await draw([plan]);
    expect(again.connections[2]!.id).toBe(first.connections[2]!.id);
    expect(state.audit.length).toBe(audits);
    const more = await draw([{ fromStopId: porto, toStopId: madrid, kind: 'custom' }, plan]);
    expect(more.connections.map((c) => c.id)).toContain(first.connections[2]!.id);
    expect(state.audit.length).toBe(audits + 1);
  });

  it('removes every connection with an empty list', async () => {
    const { draw, drawn, lisbon, porto } = await setup();
    await draw([{ fromStopId: lisbon, toStopId: porto, kind: 'custom', label: 'Same hotel' }]);
    await draw([]);
    expect(await drawn()).toEqual([]);
  });

  it('refuses a stop of another trip, a stop joined to itself and the same connection twice', async () => {
    const { app, draw, lisbon, porto } = await setup();
    const other = await app.createTrip.execute(as(ana), { title: 'Elsewhere', startDate: null });
    const { destinations } = await app.replaceDestinations.execute(as(ana), {
      tripId: other.id,
      destinations: [stop('Rome')],
    });
    const rome = destinations[0]!.id;
    const fields = async (promise: Promise<unknown>) => {
      const error = await promise.then(
        () => null,
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(ValidationError);
      return (error as ValidationError).issues.map((issue) => [issue.field, issue.code]);
    };
    expect(await fields(draw([{ fromStopId: lisbon, toStopId: rome, kind: 'alternate' }]))).toEqual(
      [['connections.0.toStopId', 'unknown_stop']],
    );
    expect(await fields(draw([{ fromStopId: porto, toStopId: porto, kind: 'custom' }]))).toEqual([
      ['connections.0.toStopId', 'same_stop'],
    ]);
    const twice = {
      fromStopId: lisbon,
      toStopId: porto,
      kind: 'alternate' as const,
      mode: 'bus' as const,
    };
    expect(await fields(draw([twice, { ...twice }]))).toEqual([
      ['connections.1', 'duplicate_connection'],
    ]);
    // Two plans B between the same stops by different ways are two connections.
    await expect(draw([twice, { ...twice, mode: 'flight' }])).resolves.toBeDefined();
  });

  it('refuses a label over 60 characters and more than the limit', async () => {
    const { draw, lisbon, porto } = await setup();
    await expect(
      draw([{ fromStopId: lisbon, toStopId: porto, kind: 'custom', label: 'x'.repeat(61) }]),
    ).rejects.toBeInstanceOf(ValidationError);
    const many = Array.from({ length: MAX_CONNECTIONS + 1 }, (_, index) => ({
      fromStopId: lisbon,
      toStopId: porto,
      kind: 'custom' as const,
      label: `Link ${index}`,
    }));
    await expect(draw(many)).rejects.toBeInstanceOf(ValidationError);
  });

  it('lets editors draw, viewers only read, and keeps strangers out as "not found"', async () => {
    const { draw, drawn, lisbon, porto, state, trip, app } = await setup();
    state.members.push({ tripId: trip.id, userId: bruno.id, role: 'viewer', joinedAt: new Date() });
    await draw([{ fromStopId: lisbon, toStopId: porto, kind: 'custom', label: 'Same hotel' }]);
    expect(await drawn(bruno)).toHaveLength(1);
    await expect(draw([], bruno)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    state.members[0] = { ...state.members[0]!, role: 'editor' };
    await expect(draw([], bruno)).resolves.toBeDefined();
    state.members.length = 0;
    await expect(
      app.listConnections.execute(as(bruno), { tripId: trip.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(draw([], bruno)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('removes a stop’s connections in the same save that removes the stop', async () => {
    const { draw, drawn, route, lisbon, porto, madrid, state, trip } = await setup();
    await draw([
      { fromStopId: lisbon, toStopId: porto, kind: 'alternate', mode: 'bus' },
      { fromStopId: porto, toStopId: madrid, kind: 'custom', label: 'Day trip' },
    ]);
    // Porto leaves the route; Lisbon and Madrid keep their ids.
    const { destinations } = await route([stop('Lisbon', { legMode: 'train' }), stop('Madrid')]);
    expect(destinations.map((d) => d.id)).toEqual([lisbon, madrid]);
    expect(await drawn()).toEqual([]);
    expect(state.connections.get(trip.id)).toEqual([]);
    expect(state.audit.at(-1)).toMatchObject({
      action: 'destination.replace',
      metadata: { count: 2, connectionsRemoved: 2 },
    });
  });

  it('keeps connections across a save that reorders the stops', async () => {
    const { draw, drawn, route, lisbon, madrid } = await setup();
    await draw([{ fromStopId: madrid, toStopId: lisbon, kind: 'custom', label: 'Fly home' }]);
    await route([stop('Madrid'), stop('Porto'), stop('Lisbon')]);
    expect(await drawn()).toMatchObject([
      { fromStopId: madrid, toStopId: lisbon, label: 'Fly home' },
    ]);
  });

  it('puts back the connections of a stop Pip removed when its proposal is undone', async () => {
    const { app, trip, draw, drawn, lisbon, porto, madrid, ai } = await setup();
    await draw([
      { fromStopId: lisbon, toStopId: porto, kind: 'alternate', mode: 'bus' },
      { fromStopId: lisbon, toStopId: madrid, kind: 'custom', label: 'Fly home' },
    ]);
    // Pip refers to stops as s1, s2… in route order: s2 is Porto.
    ai.next = JSON.stringify({
      summary: 'Skip Porto.',
      changes: [{ kind: 'removeStop', stopId: 's2', reason: 'Less travel' }],
    });
    const proposal = await app.askPip.execute(as(ana), { tripId: trip.id, request: 'Shorter' });
    await app.applyProposal.execute(as(ana), { proposalId: proposal.id, include: [0] });
    expect((await drawn()).map((c) => c.label)).toEqual(['Fly home']);
    await app.undoProposal.execute(as(ana), { proposalId: proposal.id });
    expect((await drawn()).map((c) => [c.fromStopId, c.toStopId, c.kind])).toEqual([
      [lisbon, madrid, 'custom'],
      [lisbon, porto, 'alternate'],
    ]);
  });
});
