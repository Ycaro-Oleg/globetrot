import {
  connectionListSchema,
  replaceConnectionsBody,
  tripIdSchema,
  type Application,
} from '@globetrot/application';
import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import { problemResponse, type Env } from '../http';

const security = [{ cookieAuth: [] }];
const idParams = z.object({ id: tripIdSchema });

const listConnectionsRoute = createRoute({
  method: 'get',
  path: '/v1/trips/{id}/connections',
  operationId: 'listConnections',
  tags: ['Trips'],
  summary: 'The connections between a trip’s stops',
  description:
    'Conceptual lines between two stops, never a route on the ground (ADR-0041). The `sequence` connections come ' +
    'first: each stop to the next, with the leg’s way of travel, derived from the route (their `id` is null). ' +
    'Then the ones the person drew: `alternate` (another possible way between two stops, a plan B) and `custom` ' +
    '(a free link with their own label). Anyone on the trip may read them.',
  security,
  request: { params: idParams },
  responses: {
    200: {
      description: 'The connections.',
      content: { 'application/json': { schema: connectionListSchema } },
    },
    401: problemResponse('No valid session.'),
    404: problemResponse('No such trip, or it belongs to someone else.'),
    422: problemResponse('The id is not valid.'),
  },
});

const replaceConnectionsRoute = createRoute({
  method: 'put',
  path: '/v1/trips/{id}/connections',
  operationId: 'replaceConnections',
  tags: ['Trips'],
  summary: 'Replace the connections drawn on a trip',
  description:
    'Sends every `alternate` and `custom` connection as it should be, in order (at most 100), each between two ' +
    'different stops of the trip. Sending the same list twice changes nothing; an empty list removes them all. A ' +
    'connection goes with its stop: saving a route without a stop removes its connections. The owner and editors ' +
    'only.',
  security,
  request: {
    params: idParams,
    body: { required: true, content: { 'application/json': { schema: replaceConnectionsBody } } },
  },
  responses: {
    200: {
      description: 'The connections as stored, with the route’s own sequence first.',
      content: { 'application/json': { schema: connectionListSchema } },
    },
    401: problemResponse('No valid session.'),
    402: problemResponse(
      'More trips are active than the plan keeps (`PLAN_REQUIRED`): archive one, add a pass or choose a plan.',
    ),
    403: problemResponse('A viewer of the trip: only the owner and editors change it.'),
    404: problemResponse('No such trip, or it belongs to someone else.'),
    422: problemResponse(
      'The id or the body is not valid: a stop that is not on the trip (`unknown_stop`), a connection from a stop ' +
        'to itself (`same_stop`) or the same connection twice (`duplicate_connection`).',
    ),
  },
});

/** Every handler acts for the session's own user: the actor comes from the session only. */
export function registerConnectionRoutes(app: OpenAPIHono<Env>, application: Application) {
  app.openapi(listConnectionsRoute, async (c) =>
    c.json(
      await application.listConnections.execute(c.get('actor'), {
        tripId: c.req.valid('param').id,
      }),
      200,
    ),
  );

  app.openapi(replaceConnectionsRoute, async (c) =>
    c.json(
      await application.replaceConnections.execute(c.get('actor'), {
        ...c.req.valid('json'),
        tripId: c.req.valid('param').id,
      }),
      200,
    ),
  );
}
