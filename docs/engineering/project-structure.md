# Project structure

The monorepo uses pnpm workspaces and Turborepo. Architecture and rationale: [`../architecture/overview.md`](../architecture/overview.md), [ADR-0002](../architecture/adr/0002-monorepo-and-stack.md).

## Requirements

- **Node 24 LTS** (`.nvmrc`; `engines` in the root `package.json`).
- **pnpm 10** through Corepack (`packageManager` field): `corepack enable`.
- Docker, for images and local services (see [`local-development.md`](local-development.md)).

## Layout (summary)

```
apps/
  web/      @globetrot/web      Next.js 16 App Router (the landing and public pages, account screens, settings, the app). Standalone output for Docker
  api/      @globetrot/api      Hono + OpenAPI HTTP adapter and Better Auth. Bundled with tsup into dist/
  worker/   @globetrot/worker   Background work (ADR-0017): an hourly round behind an advisory lock (housekeeping, the trial emails, the weekly reminders). Bundled with tsup into dist/
  mobile/   @globetrot/mobile   Expo app for Android and iOS (Expo Router, React Native). Built on EAS (mobile.md)
packages/
  config/       @globetrot/config       Shared tsconfig presets (base, library, nextjs)
  domain/       @globetrot/domain       Pure domain rules. Relative imports only (lint-enforced)
  application/  @globetrot/application  Commands/queries + ports. No UI/HTTP/DB framework imports (lint-enforced)
  db/           @globetrot/db           Drizzle schema, SQL migrations, connection and test-database helpers (data-model.md)
  api-client/   @globetrot/api-client   Typed client generated from the committed OpenAPI file (`pnpm api:generate`)
  tokens/       @globetrot/tokens       Design tokens (DTCG source to CSS variables and TypeScript)
  ui/           @globetrot/ui           Web components (React Aria + Tailwind) + Storybook
  i18n/         @globetrot/i18n         ICU message catalogs (en, pt-BR) and locale helpers
  storage/      @globetrot/storage      S3-compatible StoragePort adapter and settings reader (API and worker)
  mailer/       @globetrot/mailer       EmailPort adapter over Resend's HTTPS API or SMTP (API and worker)
  client-core/  @globetrot/client-core  Framework-free view logic shared by the web and the apps: map arcs, map styles, the budget plan and the money charts' numbers
  push/         @globetrot/push         PushPort adapter over Expo Push (API and worker, ADR-0040)
eslint.config.mjs   One flat ESLint config for the repo, including the architecture boundary rules
turbo.json          Task graph: build, dev, lint, typecheck, test, test:int. apps/web/turbo.json makes the web build wait for the tokens build and for the web typecheck (they share `.next`), and dev wait for the tokens build; neither waits for the Storybook build of @globetrot/ui
compose.yaml        Local services (Postgres + PostGIS, S3 storage, Mailpit). See local-development.md
infra/              Local service init scripts, the services check, the docs check, the destination curation script and the client address check for a live domain (check-client-address.mjs)
```

## What is in each app and package

Where to look, so you can find things without searching. Behaviour is documented in the owning docs linked from [`../agents/context-map.md`](../agents/context-map.md).

### `apps/api`

| File | Role |
|---|---|
| `src/index.ts` | Entry point: loads config, connects the database, serves, shuts down cleanly |
| `src/migrate.ts` | The release step (`node dist/migrate.js`): applies the migrations the image ships, then exits |
| `src/config.ts` | The API's reader of the environment ([`configuration.md`](configuration.md)) |
| `src/auth.ts` | Better Auth: email and password, Google, sessions (cookie, or bearer for the native apps, ADR-0039), verification and reset emails, the sign-up language hook (cookie or `X-Globetrot-Locale`), the email cooldown |
| `src/app.ts` | The Hono app: Origin check, `/health` and `/ready`, public routes, the session middleware that creates the actor, error handling, the OpenAPI document |
| `src/routes/*.ts` | One file per area (`trips`, `destinations`, `connections`, `day-places`, `budget`, `checklists`, `members`, `shares`, `photos`, `places`, `pip`, `billing`, `miles`, `habit`, `community`, `media`, `account`, `leads`, `preferences`, `push`, `providers`). Handlers only call one operation |
| `src/wire.ts` | Composition root: database, repositories, clock, ids, the mailer, storage, the adapters below, Better Auth |
| `src/ai.ts`, `src/places.ts`, `src/cities.ts`, `src/photos.ts`, `src/stripe.ts` | Adapters behind application ports: DeepSeek (and the dormant Anthropic backup), Geoapify place search, the GeoNames city index (`src/data/cities.json`, built by `scripts/build-cities.mjs`), Pexels and Wikipedia photos, Stripe |
| `src/monitoring.ts` | Sends unexpected errors to Sentry when `SENTRY_DSN` is set |
| `src/problem.ts`, `src/http.ts` | problem+json helpers and shared types |
| `src/openapi.ts`, `src/generate-openapi.ts` | Builds the OpenAPI document without a database; `pnpm api:generate` writes it |
| `src/testing/mailpit.ts` | Test helper that reads the mail the API sent, over Mailpit's HTTP API |
| `*.test.ts`, `*.int.test.ts` | Unit tests; integration tests (real Postgres and Mailpit) |

### `apps/mobile`

| Path | Role |
|---|---|
| `src/app/` | Expo Router screens: `welcome`, `onboarding`, `offer`, `sign-up`, `verify`, `sign-in`, `recover`, `notifications`, `(tabs)/` (Trip, Discover, Profile), `trips`, `settings`. Only routes live here (tests go in `src/tests/`) |
| `src/lib/` | Session and bearer token, the API client, auth calls, theme, language, onboarding answers and plan, the funnel after sign-up, notifications, client config |
| `src/components/` | Text, buttons, option cards, screens and the onboarding's feature illustrations |
| `app.config.ts`, `eas.json` | App identity (`br.com.globetrot.app`), plugins, EAS build profiles ([`mobile.md`](mobile.md)) |

### `apps/web`

| Path | Role |
|---|---|
| `proxy.ts` | Forwards `/api/auth/*` and `/v1/*` to the API ([ADR-0010](../architecture/adr/0010-web-proxies-the-api.md)), sends anonymous visitors of `/app` to `/login?next=…`, answers 404 for pages whose feature flag is off, and stores a `?lang=` from a link in the language cookie |
| `app/client-config/route.ts` | Public `GET /client-config` for the native apps: feature flags and partner ids from this environment (`lib/client-config.ts`, [ADR-0039](../architecture/adr/0039-native-clients-bearer-sessions.md)) |
| `app/(auth)/` | Account screens: `login`, `signup`, `recover`, `reset-password`, `email-verified`, with `_components/` (forms, password field, resend control, language switcher, the Google button) and `auth.module.css` |
| `app/(legal)/` | `/terms` and `/privacy`, published for the live product (#213) |
| `app/_interest-list/`, `app/list/`, `lib/leads.ts` | The interest list (#192): the form on the landing and the public itineraries, `/list/confirm` and `/list/unsubscribe` (the pages the list emails link to, in the email's `lang`), and the client for the public `/v1/leads` routes |
| `app/page.tsx`, `app/landing*.tsx`, `app/landing.module.css`, `app/viajar/` | The public landing page, and the same page at the short address for replies on X (`lib/short-links.ts`) |
| `app/_itinerary/`, `app/itineraries/`, `app/roteiros/`, `app/t/[slug]/` | Public pages: the suggested itineraries in each language (ADR-0028) and the shared trip with its social image and story card |
| `app/_imagery/` | The credited destination photo (#198) used by the public itineraries, Discover and the landing's example trips; the resized copies are in `public/imagery/` |
| `app/onboarding/` | The first trip in four steps |
| `app/settings/` | Settings: language and region, appearance, the weekly reminder, your data (export, delete) |
| `app/app/` | The signed-in area: `layout.tsx` (session check, then the shell), `page.tsx`, `loading.tsx`, `error.tsx`, and `_components/` (the shell: TopBar, trip switcher, account menu, bottom bar, navigation model, Pip's mini chat `pip-dock.tsx`, the money panel `money/`, offline support) |
| `app/app/(trip)/` | The trip workspace (ADR-0035): `_workspace/` (the sidebar drawer, the edge between page and map, the map pane), `trip/` (the trip's document: cover, photos, places, the itinerary), `budget/`, `lists/` |
| `app/app/board/` | The full map: `world-map.tsx` (state, tools, route panel, phone sheet), `map-canvas.tsx` (MapLibre on Geoapify's hosted tiles, pins, clusters), `pin-card.tsx`, `pin-clusters.ts`, `map-styles.ts`, `world-map.module.css` |
| `app/app/days/` | The day plan (`DaysView`, shown stacked in the trip's document); the `/app/days` page itself redirects to the itinerary |
| `app/app/trips/` | The trip list and the trip hub (`[id]`: members, sharing, the pass, the title), with `actions.ts` (server actions: open, create, archive, undo, delete) |
| `app/app/*/` | The other signed-in pages: `today`, `discover`, `community`, `passport`, `profile`, `plan`, `pip`, `invite`, `admin/metrics`, and `start` (a landing plan becomes the first trip) |
| `app/analytics.tsx`, `lib/analytics.ts` | Measurement, consent and the banner ([`analytics.md`](analytics.md)) |
| `app/actions.ts` | Server actions: language cookie, appearance, save settings |
| `i18n/` | next-intl request config (stored language wins, cookie fallback), locale helpers |
| `lib/` | Helpers, among them `api-proxy`, `app-gate`, `flags` (feature flags), `auth-client` (browser calls to `/api/auth/*`), `auth-errors` (stable codes to messages), `safe-next`, `safe-url`, `current-user`, `stored-preferences`, `trips`, `billing`, `partners`, `offline`, `upload` |
| `public/` | `fonts/` (self-hosted brand fonts with their OFL licences), `sw.js` (the service worker), `geo/` (the country shapes), `demo/` (example photos), `imagery/` (the destination photos from Wikimedia Commons) and the halftone world illustrations |
| `instrumentation.ts`, `instrumentation-client.ts` | Sentry on the server and in the browser, each only with its DSN |
| `scripts/check-auth-pages.mjs` | The real-browser check against a stand-in API (`pnpm --filter @globetrot/web test:a11y`): the account screens, the shell, the trip screens, the landing |
| `e2e/journey.mjs` | The end-to-end journey against the real API, PostgreSQL and Mailpit (`pnpm --filter @globetrot/web test:e2e`); it starts the servers and then runs `e2e/workspace.mjs` |
| `e2e/workspace.mjs` | The non-map path, trip workspace and budget journeys (#197), run by `journey.mjs` |

### Packages

| Package | Key files |
|---|---|
| `domain` | `money/`, `time/`, `trip/` (days, totals, savings, milestones, journey, status, the saving habit, money between members, timeline, calendar, the spot route), `geo/` (countries, continents, time zones, popular places and sights, distance), `suggest/` (the suggested destinations), `billing.ts` (plans, prices, credits), `assistant.ts` and `pip.ts`, `community.ts`, `media.ts`, `miles.ts`, `interest-list.ts`, `id/` (UUIDv7), `auth.ts` (password limits), `preferences.ts` |
| `application` | `operation.ts` (`defineOperation`), `ports.ts`, `errors.ts`, `authorization.ts`, `actor.ts`, one folder per area (`trips/`, `budget/`, `days/`, `checklists/`, `members/`, `assistant/`, `billing/`, `photos/`, `places/`, `community/`, `interest/`, `maintenance/` and more), `email/` (templates and batch sending), `queries/`, `testing/` (in-memory ports, exported as `@globetrot/application/testing`) |
| `db` | `src/schema/` (one file per area), `migrations/`, `src/repositories.ts` and one `*-repository.ts` per area (PostgreSQL adapters), `src/migrate.ts` (`runMigrations`), `src/admin.ts` (local-only database helpers), `scripts/migrate.ts` and `scripts/reset.ts` (the `migrate` and `reset` commands), `src/testing/` (throwaway databases) |
| `api-client` | `openapi.json` and `src/generated/schema.ts` (generated), `src/index.ts` (`createApiClient`) |
| `i18n` | `messages/en.json`, `messages/pt-BR.json`, `src/` (locales, formatting, validation), `scripts/check-messages.ts` |
| `tokens` | `source/*.tokens.json`, `scripts/build.mjs` (CSS and TS), `scripts/contrast.mjs`, `demo/` |
| `ui` | `src/*.tsx` components and stories, `.storybook/`, `scripts/check-a11y.mjs` |
| `storage` | `src/index.ts`: `storageConfigFromEnv`, the S3 adapter (SigV4 with `aws4fetch`) and an in-memory store for tests |
| `mailer` | `src/index.ts`: the `EmailPort` over Resend's HTTPS API (paced, a `429` retried) or SMTP (nodemailer); `createEmail` picks one |
| `push` | `src/index.ts`: `createExpoPush`, the `PushPort` over Expo Push (batches of 100; tokens Expo says are gone come back as invalid) |
| `config` | `tsconfig/base.json`, `library.json`, `nextjs.json` |


## Conventions

- **Internal packages generally ship TypeScript sources:** `exports` points to `src/index.ts`. The tokens package additionally builds its CSS and DTCG theme artifacts; run its build before using those artifacts. Next.js compiles them via `transpilePackages`, and the api/worker bundles inline them with tsup. Add a package to `transpilePackages` in `apps/web/next.config.ts` when the web app starts importing it.
- **Dependency direction:** `apps/*` → `application` → `domain`. `domain` imports nothing. Adapters (db, HTTP, AI, Stripe, …) depend on `application` ports, never the reverse.
- Every package with code has `lint` and `typecheck`, and `test` when it has tests (`@globetrot/mailer` has none yet; `@globetrot/config` has no scripts). Apps add `dev`, `build`, `start`. Others are specific: `test:int` (api, db), `test:a11y` (web, ui), `test:e2e` (web), `generate:openapi` (api), `generate` (api-client, db), `migrate`, `reset` and `check` (db), `build` (tokens; ui, where it builds the Storybook) and `storybook` (ui).
- **Tests:** Vitest, colocated as `*.test.ts(x)` next to the code.
- **Versions** are pinned exactly in `package.json`. TypeScript stays on 6.0.x until typescript-eslint supports 7.x.
- **Formatting:** Prettier for code and config. Markdown and `.github/` templates are formatted by hand.

## Commands (repo root)

| Command | What |
|---|---|
| `pnpm install` | Install all workspaces |
| `pnpm dev` | Run all apps in watch mode (web :3000, api :4000, worker); builds the tokens first |
| `pnpm build` | Build everything that has a build step: the apps, the tokens and the Storybook |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Checks across all workspaces (Turborepo-cached) |
| `pnpm check` | `docs:check`, then lint, typecheck and unit tests (not `format:check` or the build) |
| `pnpm test:int` | Integration tests against real PostgreSQL and Mailpit (run `pnpm services:up` first). Not part of `pnpm test` |
| `pnpm docs:check` | Documentation: links, anchors, repository paths, the docs and ADR indexes, the context map, settings, the API contract, tables, migrations, catalog namespaces, the current-state date |
| `pnpm verify:web` | Builds the web app, then runs its real-browser check (below) |
| `pnpm --filter @globetrot/web test:a11y` | Real-browser check (Chromium and axe) of the built web app against a stand-in API: the account screens, the shell, the trip screens, the landing (needs `pnpm turbo run build --filter=@globetrot/web` and Chromium) |
| `pnpm --filter @globetrot/web test:e2e` | The end-to-end journey against the real API, PostgreSQL and Mailpit (needs the services, migrations and `pnpm turbo run build --filter=@globetrot/web --filter=@globetrot/api`) |
| `pnpm services:up` / `services:check` / `services:logs` / `services:down` / `services:reset` | Local services ([`local-development.md`](local-development.md)) |
| `pnpm --filter @globetrot/db migrate \| reset \| generate` | Apply migrations, rebuild the local database, generate a migration from the schema |
| `pnpm api:generate` | After changing an API route or schema: rewrite `packages/api-client/openapi.json` and the generated client types (two tests fail while they are stale) |
| `pnpm --filter @globetrot/api <script>` | Run a script in one workspace |
| `pnpm format` / `pnpm format:check` | Prettier |

## Docker images

Build from the repository root (each Dockerfile runs `turbo prune` for its app):

```bash
docker build -f apps/web/Dockerfile -t globetrot-web .
docker build -f apps/api/Dockerfile -t globetrot-api .
docker build -f apps/worker/Dockerfile -t globetrot-worker .
```

- `web` serves on `PORT` (default 3000). `api` serves on `PORT` (default 4000), with liveness at `/health` and readiness (the database answers) at `/ready`, which the image's health check calls; it also carries the SQL migrations for the release step (`node dist/migrate.js`). `worker` has no port.
- All images run as the unprivileged `node` user and stop cleanly on SIGTERM. Railway builds them from `main` ([launch runbook](launch-runbook.md)).

## Adding a package

1. Create `packages/<name>/` with `package.json` (`"name": "@globetrot/<name>"`, `exports` → `./src/index.ts`, the standard scripts, and `@globetrot/config` as a devDependency), plus `tsconfig.json` extending a preset.
2. Add a smoke test.
3. Document the package in this file. If it introduces a new architectural boundary, add a lint rule in `eslint.config.mjs`.
