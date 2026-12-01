// Connections between stops against a real PostgreSQL: draw, read, refuse, the route taking a stop's connections
// with it, access by role, the constraints and the cascade with the trip.
import { randomBytes } from 'node:crypto';
import { schema } from '@globetrot/db';
import { createFakeEmail } from '@globetrot/application/testing';
import { createTestDatabase, type TestDatabase } from '@globetrot/db/testing';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { loadApiConfig } from './config';
import { createServices } from './wire';

const PASSWORD = 'correct horse battery staple';
const databases: TestDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.drop()));
});

let addressCounter = 0;
const nextAddress = () => `198.18.1.${++addressCounter}`;

async function harness() {
  const database = await createTestDatabase();
  databases.push(database);
  const config = loadApiConfig({
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    REQUIRE_VERIFIED_EMAIL: 'false',
  });
  const { app } = createServices(database.db, config, { email: createFakeEmail().port });
  const origin = config.auth.baseURL;

  async function signUp(name: string, email: string) {
    const response = await app.request(`${origin}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': nextAddress() },
      body: JSON.stringify({ name, email, password: PASSWORD }),
    });
    expect(response.status).toBe(200);
    return response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
  }
  const call = async (cookie: string | null, method: string, path: string, body?: unknown) => {
    const response = await app.request(`${origin}${path}`, {
      method,
      headers: {
        origin,
        ...(cookie ? { cookie } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { response, json: (await response.json()) as Record<string, unknown> };
  };
  return { database, signUp, call };
}

type Connection = {
  id: string | null;
  kind: string;
  fromStopId: string;
  toStopId: string;
  mode: string | null;
  label: string | null;
};
const stop = (name: string, extra: Record<string, unknown> = {}) => ({
  placeKey: `test:${name}`,
  name,
  latitude: 39,
  longitude: -9,
  nights: 2,
  ...extra,
});

/** Ana's trip: Lisbon (by train) → Porto → Madrid. */
async function tripWithRoute() {
  const env = await harness();
  const ana = await env.signUp('Ana', 'ana@example.com');
  const { json: trip } = await env.call(ana, 'POST', '/v1/trips', { title: 'Iberia' });
  const id = trip.id as string;
  const route = (destinations: ReturnType<typeof stop>[]) =>
    env.call(ana, 'PUT', `/v1/trips/${id}/destinations`, { destinations });
  const { json } = await route([
    stop('Lisbon', { legMode: 'train' }),
    stop('Porto'),
    stop('Madrid'),
  ]);
  const [lisbon, porto, madrid] = (json.destinations as { id: string }[]).map((d) => d.id) as [
    string,
    string,
    string,
  ];
  const path = `/v1/trips/${id}/connections`;
  const list = async (cookie: string | null = ana) => env.call(cookie, 'GET', path);
  const draw = (connections: unknown[], cookie: string = ana) =>
    env.call(cookie, 'PUT', path, { connections });
  return { ...env, ana, id, route, path, list, draw, lisbon, porto, madrid };
}

describe('connections against a real database', () => {
  it('answers the route’s sequence, stores what the person draws and keeps it across saves', async () => {
    const { list, draw, lisbon, porto, madrid, database, id } = await tripWithRoute();
    const empty = await list();
    expect(empty.response.status).toBe(200);
    expect(empty.json.connections).toEqual([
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

    const saved = await draw([
      { fromStopId: lisbon, toStopId: porto, kind: 'alternate', mode: 'bus', label: ' Night bus ' },
      { fromStopId: madrid, toStopId: lisbon, kind: 'custom', label: 'Fly home' },
    ]);
    expect(saved.response.status).toBe(200);
    const drawn = (saved.json.connections as Connection[]).slice(2);
    expect(drawn).toMatchObject([
      { kind: 'alternate', fromStopId: lisbon, toStopId: porto, mode: 'bus', label: 'Night bus' },
      { kind: 'custom', fromStopId: madrid, toStopId: lisbon, mode: null, label: 'Fly home' },
    ]);

    // The same list again keeps the same rows.
    const again = await draw([
      { fromStopId: lisbon, toStopId: porto, kind: 'alternate', mode: 'bus', label: 'Night bus' },
      { fromStopId: madrid, toStopId: lisbon, kind: 'custom', label: 'Fly home' },
    ]);
    expect((again.json.connections as Connection[]).slice(2).map((c) => c.id)).toEqual(
      drawn.map((c) => c.id),
    );
    const rows = await database.db
      .select()
      .from(schema.pinConnection)
      .where(eq(schema.pinConnection.tripId, id));
    expect(rows.map((row) => [row.kind, row.position])).toEqual([
      ['alternate', 0],
      ['custom', 1],
    ]);
    // Audited with counts only.
    const audits = await database.db
      .select()
      .from(schema.auditEvent)
      .where(eq(schema.auditEvent.action, 'connection.replace'));
    expect(audits.map((event) => event.metadata)).toEqual([{ count: 2, alternate: 1, custom: 1 }]);
  });

  it('takes a stop’s connections with it when the route is saved without the stop', async () => {
    const { route, list, draw, lisbon, porto, madrid } = await tripWithRoute();
    await draw([
      { fromStopId: lisbon, toStopId: porto, kind: 'alternate', mode: 'bus' },
      { fromStopId: madrid, toStopId: lisbon, kind: 'custom', label: 'Fly home' },
    ]);
    const saved = await route([stop('Lisbon', { legMode: 'train' }), stop('Madrid')]);
    expect(saved.response.status).toBe(200);
    const { json } = await list();
    expect((json.connections as Connection[]).map((c) => [c.kind, c.label])).toEqual([
      ['sequence', null],
      ['custom', 'Fly home'],
    ]);
  });

  it('refuses stops that are not on the trip, a stop joined to itself and the same connection twice', async () => {
    const { draw, lisbon, porto } = await tripWithRoute();
    const stranger = '0193c0a8-7b1e-7c4a-9e2f-3d5a6b7c8d55';
    const unknown = await draw([{ fromStopId: lisbon, toStopId: stranger, kind: 'alternate' }]);
    expect(unknown.response.status).toBe(422);
    expect(unknown.json).toMatchObject({
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'connections.0.toStopId', code: 'unknown_stop' }],
    });
    const itself = await draw([{ fromStopId: porto, toStopId: porto, kind: 'custom' }]);
    expect(itself.json).toMatchObject({ errors: [{ code: 'same_stop' }] });
    const twice = { fromStopId: lisbon, toStopId: porto, kind: 'custom', label: 'Same hotel' };
    expect((await draw([twice, twice])).json).toMatchObject({
      errors: [{ field: 'connections.1', code: 'duplicate_connection' }],
    });
    expect(
      (await draw([{ fromStopId: lisbon, toStopId: porto, kind: 'sequence' }])).response.status,
    ).toBe(422);
  });

  it('lets a viewer read, keeps them from changing, and answers "not found" to anyone else', async () => {
    const { signUp, call, list, draw, id, ana, lisbon, porto } = await tripWithRoute();
    const bruno = await signUp('Bruno', 'bruno@example.com');
    expect((await list(bruno)).response.status).toBe(404);
    expect((await draw([], bruno)).response.status).toBe(404);
    expect((await list(null)).response.status).toBe(401);

    const invite = await call(ana, 'POST', `/v1/trips/${id}/invites`, { role: 'viewer' });
    expect(invite.response.status).toBe(201);
    expect(
      (await call(bruno, 'POST', `/v1/invites/${invite.json.token as string}`)).response.status,
    ).toBe(200);
    await draw([{ fromStopId: lisbon, toStopId: porto, kind: 'custom', label: 'Same hotel' }]);
    const read = await list(bruno);
    expect(read.response.status).toBe(200);
    expect((read.json.connections as Connection[]).at(-1)).toMatchObject({ label: 'Same hotel' });
    const change = await draw([], bruno);
    expect(change.response.status).toBe(403);
    expect(change.json).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('keeps the database’s own rules and goes away with the trip', async () => {
    const { database, draw, call, ana, id, lisbon, porto } = await tripWithRoute();
    const row = {
      id: '0193c0a8-7b1e-7c4a-9e2f-3d5a6b7c8d56',
      tripId: id,
      fromDestinationId: lisbon,
      toDestinationId: porto,
      kind: 'alternate',
      position: 0,
    };
    // The database refuses what the API would never send.
    await expect(
      database.db.insert(schema.pinConnection).values({ ...row, kind: 'sequence' }),
    ).rejects.toThrow();
    await expect(
      database.db.insert(schema.pinConnection).values({ ...row, toDestinationId: lisbon }),
    ).rejects.toThrow();
    await expect(
      database.db.insert(schema.pinConnection).values({ ...row, label: ' padded ' }),
    ).rejects.toThrow();
    await expect(
      database.db.insert(schema.pinConnection).values({ ...row, mode: 'teleport' }),
    ).rejects.toThrow();

    await draw([{ fromStopId: lisbon, toStopId: porto, kind: 'alternate' }]);
    expect((await call(ana, 'POST', `/v1/trips/${id}/archive`)).response.status).toBe(200);
    expect((await call(ana, 'DELETE', `/v1/trips/${id}`)).response.status).toBe(200);
    const left = await database.db
      .select()
      .from(schema.pinConnection)
      .where(eq(schema.pinConnection.tripId, id));
    expect(left).toEqual([]);
  });
});
