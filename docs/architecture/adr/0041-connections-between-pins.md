# 0041. Connections between pins: a derived sequence, plans B and free links between stops, saved like the route

- Status: Accepted (the owner decided on 2026-11-30: "Construímos conexões", and chose each point below)
- Date: 2026-11-30

## Context
The business rules ask for first-class connections between pins, of three kinds (`sequence`, `alternate`, `custom`), drawn as conceptual lines and never as a route on the ground. Until now the app had only the stops' order and one way of travel per leg (`legMode`): the board drew an arc between consecutive stops and a badge per leg, and nothing else could link two pins. The rule left open what `alternate` and `custom` mean, what a connection may join, whether the sequence is stored, who may change connections, and what happens to them when a pin goes.

The route is saved as a whole (`replaceDestinations` deletes the trip's stops and writes them again inside one transaction, keeping each stop's id by its place key), and the board's Undo works on whole versions of the route.

## Decision
The owner chose each of these on 2026-11-30:

- **Kinds.** `sequence` is the route itself: each stop to the next, with the leg's way of travel. `alternate` is **another possible way between two stops (a plan B)**, drawn as a violet dash; `custom` is **a free link with the person's own label** ("day trip", "same hotel"), drawn as an ink dotted line. Neither changes the order, the nights, the days or the distances. Both take an optional label (1 to 60 characters) and an optional way of travel (`LEG_MODES`). A connection goes from one stop to another (no stop to itself); the same connection twice is refused, and two plans B between the same stops by different ways are two connections. At most 100 per trip.
- **Ends: stops only** (the board's main pins). Spots have no stable id (they are jsonb on the stop) and day places have no point on the map; inside a stop, the spot route (A→B→C) already draws a line between places.
- **The sequence stays derived** from the stops' order and their `legMode`, never stored. `GET /v1/trips/{id}/connections` answers it first (with `id: null`), then the drawn ones.
- **Who may change them:** the owner and editors, like the route ([ADR-0024](0024-trip-members.md)); viewers read them; the public link (`/t/{slug}`) does not show them.
- **A connection goes with its stop.** Every operation that replaces the route (the board's save, applying a Pip proposal) removes the connections whose stop left it, in the same transaction. The board's Undo brings back the stop and its connections together (its history holds both); Pip's Undo puts back the connections its change removed.

How it is built:

- **Domain** (`packages/domain/src/trip/connections.ts`): the kinds, the limits, `sequenceConnections`, `joinsRoute` and `connectionKey`.
- **Application** (`packages/application/src/connections/`): `listConnections` (query, `view`) and `replaceConnections` (command, `edit`), plus `pruneConnections` and `restoreConnections`, called by `replaceDestinations`, `applyProposal` and `undoProposal`. A port (`ConnectionReader`, `ConnectionWriter`) like the route's.
- **Storage:** a `pin_connection` table (migration `0036_pin_connection`): the trip (cascade), the two stop ids, the kind, the way of travel, the label and the position. The stop ids are **not foreign keys**, for the same reason as `trip_place.destination_id`: the route's rows are replaced on every save, so the operations prune instead. A connection that stays the same keeps its id and the day it was drawn; sending the same list twice writes nothing. Audited as `connection.replace` with counts by kind, never which stops or labels.
- **API:** `GET` and `PUT /v1/trips/{id}/connections`, replace-all like the route. The `PUT` names stops by their ids from `GET /v1/trips/{id}/destinations`; a stop that is not on the trip is `422 unknown_stop`, a stop joined to itself `422 same_stop`, the same connection twice `422 duplicate_connection`.
- **Board:** the stop's panel lists its connections in words, with Edit and Remove, and a form ("Connect to", the kind as radio buttons with what each means, "How", "Label") that works by keyboard and screen reader: focus moves into the form and back, Escape closes it, every change is announced and can be undone. Under the stops, the route lists every connection; a click opens the stop it starts from. On the map the lines bow away from the route's own leg (a plan B one way, a link the other) with a badge, which hides inside a cluster like the leg badges. The board saves the route first, then the connections by the stop ids that save answered, a moment after the last change.

## Alternatives considered
- **`alternate` as a whole second route** the person could switch to: a much larger feature that touches days and nights; the owner chose the plan B between two stops.
- **Connections between spots or day places too:** spots would need their own ids (a migration of the stops' jsonb), and day places a point on the map. Later, if people ask.
- **A stored `sequence`:** one row per leg, rewritten on every reorder, duplicating `legMode` and able to disagree with it.
- **Connections inside the route's `PUT`:** one request and trivially atomic, but it would make the route's contract carry another resource. A separate replace-all endpoint keeps both contracts plain; the board orders the two saves.
- **Foreign keys from the connection to the stops with a cascade:** the route's save deletes and rewrites every stop, so a cascade would erase every connection on every save. Changing that save into an update in place touches the trip's core path before launch; pruning in the same transaction gives the same rule.
- **Keeping a removed stop's connections hidden until the stop came back:** they would reappear days later when the same city was added again, and orphan rows would pile up. The owner chose that they go with the stop, with Undo.

## Consequences
- A plan B or a link is one form away on the board and readable in words in the panel; the route itself is unchanged.
- The account export lists them per trip (`trips[].connections`, [ADR-0015](0015-account-export-and-deletion.md)).
- The board has no viewer mode yet: a viewer sees the editing controls and gets the save error, as for every other change on the board (the API refuses with `403`).
- Follow-ups: the connections on the trip workspace's map and the public itinerary if the owner wants them; spots as ends; Pip proposing connections.

## Later changes

- 2026-12-01 (#260): built as decided: `GET` and `PUT /v1/trips/{id}/connections`, the `pin_connection` table (migration `0036_pin_connection`), the stop panel's form and the list under the route on the full map, the account export.
