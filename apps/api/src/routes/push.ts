import { pushTokenSchema, registerPushTokenFields, type Application } from '@globetrot/application';
import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import { problemResponse, type Env } from '../http';

const security = [{ cookieAuth: [] }];
const ok = {
  description: 'Done.',
  content: { 'application/json': { schema: z.object({ ok: z.literal(true) }) } },
};

const registerRoute = createRoute({
  method: 'put',
  path: '/v1/me/push-tokens',
  operationId: 'registerPushToken',
  tags: ['Account'],
  summary: 'Let this device receive the caller’s notifications',
  description:
    'Sent by the mobile app after the person allowed notifications on the phone (ADR-0038). Registering the same ' +
    'token again only refreshes it; a token another account held moves to the caller.',
  security,
  request: {
    body: { required: true, content: { 'application/json': { schema: registerPushTokenFields } } },
  },
  responses: {
    200: ok,
    401: problemResponse('No valid session.'),
    422: problemResponse('The token or the platform is not valid.'),
  },
});

const removeRoute = createRoute({
  method: 'delete',
  path: '/v1/me/push-tokens/{token}',
  operationId: 'removePushToken',
  tags: ['Account'],
  summary: 'Stop notifications on a device',
  description: 'Sent on sign-out, or when the person turns notifications off in the app.',
  security,
  request: { params: z.object({ token: pushTokenSchema }) },
  responses: {
    200: ok,
    401: problemResponse('No valid session.'),
    404: problemResponse('The caller holds no such token.'),
    422: problemResponse('The token is not valid.'),
  },
});

/** The actor comes from the session only; a token is never enough to act for anyone. */
export function registerPushRoutes(app: OpenAPIHono<Env>, application: Application) {
  app.openapi(registerRoute, async (c) =>
    c.json(await application.registerPushToken.execute(c.get('actor'), c.req.valid('json')), 200),
  );
  app.openapi(removeRoute, async (c) =>
    c.json(await application.removePushToken.execute(c.get('actor'), c.req.valid('param')), 200),
  );
}
