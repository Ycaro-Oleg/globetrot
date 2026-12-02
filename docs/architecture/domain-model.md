# Domain model

Status: **conceptual, mostly implemented**. The physical schema is in `packages/db` and described in [`data-model.md`](data-model.md#schema-reference). Built: Identity, Profile and Preferences, Trip Planning (trips, stops with their spots, notes and to-dos, connections between stops, day places, checklists, members and invites, public links), Finance (costs with their conversion provenance, the trip's and each person's savings, weekly check-ins, miles), the Assistant, Progression (commemorative visas and readiness stamps), Social, Media, Billing, account emails and Audit. Not built: a places table, free pins as entities, accommodation and transportation details, attachments, XP and ranks, agent grants and in-app notifications. The pure rules live in `packages/domain`. Rules referenced here are owned by [`../product/business-rules.md`](../product/business-rules.md).

## Bounded contexts

```mermaid
flowchart TB
  ID[Identity] --> PR[Profile & Preferences]
  PR --> TP[Trip Planning]
  GEO[Geo] --> TP
  TP --> FIN[Finance]
  TP --> AS[Assistant]
  FIN --> AS
  TP --> PG[Progression]
  PG --> SO[Social]
  ID --> BI[Billing]
  BI -. entitlements .-> AS
  ALL[[Audit · Notification · Media]]
```

| Context | Entities | Notes |
|---|---|---|
| **Identity** | User, Session, Account (OAuth link), AgentGrant | User, Session and Account are Better Auth's. AgentGrant (scoped, revocable access for external MCP clients) comes with the MCP server |
| **Profile & Preferences** | UserPreference (one row per user; `Profile` later) | `locale`, `currency` (starts in BRL in pt-BR or from Brazil, else USD: ADR-0043), `homeCountry`, `nationality`, `timeZone`, `units`, `theme`, `motion`, the home city and its point, Pip's opt-in, look and name, the weekly reminder and the trip notifications. All independent: no field is derived from another, except the starting currency of a new account. Physical shape: [`data-model.md`](data-model.md#user-preferences) |
| **Geo** | Place, GeocodeCache | Not built as entities. City search is a built-in GeoNames index in the API's memory, addresses and places come from Geoapify behind `GeocodingPort`, and a stop keeps its own name, country, region and point ([ADR-0003](adr/0003-map-stack.md)) |
| **Trip Planning** | Trip, Destination (stop), Pin, PinConnection, ItineraryDay, Activity, Accommodation, Transportation, Checklist, ChecklistItem, Note, Attachment, TripMember, TripInvite, TripShare | Described below |
| **Finance** | Budget, Expense, ExchangeRate, SavingsGoal, SavingsEntry | Built: expenses with the conversion's provenance on each row (no ExchangeRate entity yet), each for the whole trip or for one stop, the trip's savings and ceiling, each person's part and savings, weekly check-ins (the savings entries) and miles. See [`money.md`](money.md) |
| **Assistant** | AIProposal, ProposalChange, AIUsage | A change list with status `proposed / applied / discarded / undone`; the changes are a validated list on the proposal |
| **Progression** | Passport, VisaPage, Stamp, Milestone, Achievement, XPEvent, Rank | Built: commemorative visas (one per country, on the passport screen) and the nine readiness milestones with the day each was first earned. XPEvent (an immutable ledger), achievements and ranks come later |
| **Social** (community, v2) | CommunityProfile (handle), Post (moment, tip, route, visa, goal), Comment, Like, Save, Follow, Mute, Report. Block and Collection later | `canSeePost` decides visibility; shared trips are snapshots ([ADR-0013](adr/0013-community.md)). Hidden behind `FEATURE_COMMUNITY`. Physical shape: [`data-model.md`](data-model.md#community) |
| **Media** | MediaAsset | EXIF, GPS and other metadata removed on upload ([ADR-0014](adr/0014-photos-and-storage.md)) |
| **Billing** | Customer, Subscription, Entitlement, PlanConfig | Built: the subscription (the provider's ids on its row), the credit ledger, trip passes (revoked by a full refund), referral codes, free pass credits and the refunds and disputes Stripe reported (`payment_issue`, for the owner). Entitlements are computed by the domain from the plan, the free week and passes; prices and limits are constants in `packages/domain/src/billing.ts` ([ADR-0019](adr/0019-plans-trial-and-pip-credits.md), [ADR-0023](adr/0023-free-plan-trip-pass-and-prices-in-reais.md)), never in the copy |
| **Notification** | Notification, NotificationPreference | Email: the trial notices, the weekly reminder (with its on/off preference) and the interest list. Push to the phone app ([ADR-0040](adr/0040-push-notifications.md)): the weekly nudge, the free week ending, the trip countdown and someone joining, under the weekly reminder and the trip notifications preferences, with the registered devices (`push_token`) and the countdowns already sent (`push_notice`). No in-app notifications |
| **Audit** | AuditEvent, IdempotencyKey | Every mutation is audited, with field names and counts, never personal values |

## Trip Planning details

- **Trip**: `ownerId`, `title`, `startDate` (local date), `currency`, `status` (`active | traveling | completed | archived`), `visibility` (always `private`; a public link is a TripShare). `stage` is **derived**.
- **Destination**: an ordered stop on the route, the main pin on the board. As built: `placeKey` (the client's key for the place, not a foreign key), name, country, region and point, `position`, `nights`, `note`, `legMode` (how they travel to the next stop), `visited`, its spots, to-dos and photos, and `spotRoute`. There is no `draft` state: Pip's proposed stops stay in the proposal until applied.
- **Pin**: any other board marker. As built, a stop's **spots**: `name`, `kind` (`stay | food | sight | shop | transport | other`), an optional point and `done`, kept on the stop (at most 30). Free pins outside a stop are not built.
- **PinConnection**: conceptual, not a geographic route ([ADR-0041](adr/0041-connections-between-pins.md)). As built, between two stops: `sequence` is derived from the stops' order and each stop's `legMode` (never stored); `alternate` (a plan B) and `custom` (a free link) are stored (`pin_connection`), each with an optional label and way of travel, and go with their stop. Inside a stop, the A→B→C line between its spots (`spotRoute`) plays that part.
- **ItineraryDay** is derived from stops and nights. **Activity**: as built, a day place (`trip_place`): a name and minutes, optionally a stop, on a day or on "No day", in order.
- **Accommodation / Transportation**: structured details (dates, provider, confirmation reference, links), their costs linked as Expenses. Not built.
- **TripMember / TripInvite / TripShare**: the people who plan the trip with its owner (`editor` or `viewer`), the invite links that bring them in, and the trip's public link ([ADR-0024](adr/0024-trip-members.md), [business rules](../product/business-rules.md#sharing-a-trip)).

## Relationships (simplified)

Conceptual: the tables as built, with their keys, are in [`data-model.md`](data-model.md#schema-reference).

```mermaid
erDiagram
  USER ||--|| PROFILE : has
  USER ||--o{ TRIP : owns
  USER ||--|| PASSPORT : has
  TRIP ||--o{ DESTINATION : "ordered stops"
  TRIP ||--o{ PIN : has
  TRIP ||--o{ PIN_CONNECTION : has
  DESTINATION ||--o{ PIN_CONNECTION : joins
  TRIP ||--o{ ACTIVITY : schedules
  TRIP ||--o{ EXPENSE : budgets
  TRIP ||--o| SAVINGS_GOAL : has
  TRIP ||--o{ CHECKLIST_ITEM : has
  TRIP ||--o{ AI_PROPOSAL : receives
  TRIP ||--|| VISA_PAGE : "stamped on"
  PASSPORT ||--o{ VISA_PAGE : contains
  PASSPORT ||--o{ STAMP : collects
  DESTINATION }o--|| PLACE : at
  EXPENSE }o--o| EXCHANGE_RATE : "converted with"
  PLACE ||--o{ PLACE : parent
```

## Application layer conventions

- Every operation is a **command** (mutation) or a **query**, with a Zod input/output schema. These schemas later become API contracts and MCP tool contracts.
- Commands take an `actor` and authorize against it. Today the only actor is a user from the session (`Actor` in `packages/application/src/actor.ts`); Pip acting on behalf of a user and MCP grants join it later.
- Mutations that a retry could duplicate accept an **idempotency key** (creating a trip or a post, copying a route). Every mutation is audited, so AI- and MCP-originated ones will be too.
- Sensitive commands can require **explicit confirmation**: Pip's changes wait as a pending AIProposal until the person applies them, deleting the account asks for its email again, and only an archived trip can be deleted.
