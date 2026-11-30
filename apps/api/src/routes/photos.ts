import { tripIdSchema, tripPhotosSchema, type Application } from '@globetrot/application';
import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi';
import { problemResponse, type Env } from '../http';

const tripPhotosRoute = createRoute({
  method: 'get',
  path: '/v1/trips/{id}/photos',
  operationId: 'tripPhotos',
  tags: ['Photos'],
  summary: 'Photos that bring a trip to life',
  description:
    'A cover and a gallery of the country with the most nights (stock photos, when the photo provider is ' +
    'configured), a photo per stop and up to 6 notable places near each of the first 6 stops, each with a photo ' +
    'of that very place (Wikipedia), without places already on the plan. Photos are hotlinked from their source: ' +
    'show each one’s `credit` (and `license`) linking to its `pageUrl`. Any part may be empty. `429` after 20 a ' +
    'minute (ADR-0038).',
  security: [{ cookieAuth: [] }],
  request: {
    params: z.object({ id: tripIdSchema }),
    query: z.object({ language: z.enum(['en', 'pt-BR']).optional() }),
  },
  responses: {
    200: {
      description: 'The cover, the gallery and each stop’s photo and places.',
      content: { 'application/json': { schema: tripPhotosSchema } },
    },
    401: problemResponse('No valid session.'),
    404: problemResponse('No such trip, or it belongs to someone else.'),
    429: problemResponse('Too many requests.'),
  },
});

export function registerPhotoRoutes(app: OpenAPIHono<Env>, application: Application) {
  app.openapi(tripPhotosRoute, async (c) =>
    c.json(
      await application.tripPhotos.execute(c.get('actor'), {
        tripId: c.req.valid('param').id,
        language: c.req.valid('query').language ?? 'en',
      }),
      200,
    ),
  );
}
