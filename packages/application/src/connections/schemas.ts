import {
  CONNECTION_KINDS,
  CONNECTION_LABEL_MAX_LENGTH,
  DRAWN_CONNECTION_KINDS,
  LEG_MODES,
  MAX_CONNECTIONS,
  type Connection,
} from '@globetrot/domain';
import { z } from 'zod';

/** What a client sends for one connection it draws. The server decides ids and positions. */
export const connectionFields = z.object({
  fromStopId: z.uuid().meta({
    description: 'The stop it starts from: a stop id from `GET /v1/trips/{id}/destinations`.',
  }),
  toStopId: z.uuid().meta({ description: 'The stop it leads to: another stop of the same trip.' }),
  kind: z.enum(DRAWN_CONNECTION_KINDS).meta({
    description:
      '`alternate`: another possible way between the two stops (a plan B). `custom`: a free link with your own label. The `sequence` is the route itself and is never sent.',
  }),
  mode: z
    .enum(LEG_MODES)
    .nullable()
    .optional()
    .transform((value) => value ?? null)
    .meta({ description: 'How they would travel, if known.' }),
  label: z
    .string()
    .trim()
    .max(CONNECTION_LABEL_MAX_LENGTH)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null))
    .meta({
      description: `A short label (at most ${CONNECTION_LABEL_MAX_LENGTH} characters). Blank is no label.`,
      example: 'Night train',
    }),
});

export const replaceConnectionsBody = z.object({
  connections: z
    .array(connectionFields)
    .max(MAX_CONNECTIONS)
    .meta({
      description: `Every connection the person drew on the trip, in order (at most ${MAX_CONNECTIONS}). An empty list removes them all.`,
    }),
});

export const connectionSchema = z.object({
  id: z.uuid().nullable().meta({
    description:
      'Null for `sequence`: derived from the stops’ order and each leg’s way of travel, never stored.',
  }),
  kind: z.enum(CONNECTION_KINDS),
  fromStopId: z.uuid(),
  toStopId: z.uuid(),
  mode: z.enum(LEG_MODES).nullable(),
  label: z.string().nullable(),
});
export type ConnectionView = z.infer<typeof connectionSchema> & Connection;

export const connectionListSchema = z.object({
  connections: z.array(connectionSchema).meta({
    description:
      'The route’s own `sequence` connections first (each stop to the next), then the ones the person drew, in their order. Conceptual lines, never a route on the ground.',
  }),
});
