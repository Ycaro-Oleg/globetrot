# Architecture overview

Status: **approved direction, built and live** on Railway ([ADR-0034](adr/0034-hosting-on-railway.md)); the Expo app is in progress (its foundation is on `develop`, [`mobile.md`](../engineering/mobile.md)) and the MCP server is still to come. Decisions are recorded in [`adr/`](adr/). "What exists today" below says which boxes of the diagram are real.

## Shape

```mermaid
flowchart LR
  subgraph Clients
    W[apps/web<br/>Next.js: landing + app]
    M[apps/mobile<br/>Expo, in progress]
    P[Pip companion]
    X[apps/mcp<br/>MCP server, M12+]
  end
  W & M & P & X --> API[apps/api<br/>Hono + OpenAPI]
  API --> APP[packages/application<br/>commands & queries<br/>authz · idempotency · audit]
  JOBS[apps/worker<br/>hourly housekeeping and emails] --> APP
  APP --> DOM[packages/domain<br/>pure rules: Money, dates,<br/>totals, savings, plans, milestones]
  APP --> DB[(PostgreSQL + PostGIS)]
  APP --> PORTS[Ports: Geocoding · Photos · AI ·<br/>Storage · Payments · Email · Push]
```

**The core rule:** web, mobile, Pip, the MCP server, background jobs and admin tools all call the **same** application commands and queries. UI components hold no business rules.

## What exists today

| Piece | State |
|---|---|
| `apps/web` | Built and live: the landing with its trip planner, the public itineraries (`/roteiros`, `/itineraries`) and shared trips (`/t/{slug}`), the account screens, onboarding, and the app: the trip workspace (`/app/trip`, budget, checklist), the full map (`/app/board`), Today, Pip, the plan page, profile, passport, discover, invites, the admin metrics and the community (behind `FEATURE_COMMUNITY`). Also the proxy to the API, an offline service worker for paid trips, and consent-gated analytics |
| `apps/api` | Built: Hono + OpenAPI, Better Auth, every operation under `/v1` ([`api-contracts.md`](api-contracts.md)), and the Stripe and inbound-email webhooks |
| `apps/worker` | Built: an hourly round behind a Postgres advisory lock: housekeeping, the trial emails, the weekly reminders and the phone pushes ([ADR-0017](adr/0017-worker-housekeeping.md), [ADR-0040](adr/0040-push-notifications.md)). No queue |
| `apps/mobile` | In progress (milestone "Native apps (Expo)"): the Expo app's foundation, onboarding, the offer, account screens, the notification prompt, trips and settings, on bearer sessions ([ADR-0039](adr/0039-native-clients-bearer-sessions.md), [`mobile.md`](../engineering/mobile.md)). No store build yet |
| `apps/mcp` | Not started (M12+) |
| `packages/domain` | Built: money, dates, trip derivations, savings and the saving habit, members' money, milestones, plans and billing rules, suggested plans and their reference rates, miles, community visibility, image cleaning, countries and popular places, time zones, ids |
| `packages/application` | Built: the operation convention, the ports and every feature's operations, the email templates, the worker's jobs and the error reporter |
| `packages/db` | Built: the Drizzle schema (52 tables), 39 migrations (`0000` to `0038`) and the repositories ([`data-model.md`](data-model.md)) |
| `packages/api-client`, `client-core` (view logic shared by the web and the apps), `tokens`, `ui`, `i18n`, `config`, `mailer`, `storage`, `push` | Built (`push` sends through Expo Push, [ADR-0040](adr/0040-push-notifications.md)) |
| Libraries in use | MapLibre GL JS (on Geoapify's hosted tiles), Recharts, React Aria Components, `next-intl`, Lucide, GSAP (the landing's scrolling), open-bot-avatar (Pip), `@sentry/nextjs`, `posthog-js`, `nodemailer`, `aws4fetch` |
| Chosen once, **not installed** | TanStack Query, Zustand, `motion`, Rive, `pg-boss`, the Vercel AI SDK, d3. Each arrives only with a feature that needs it, with the justification the dependency rules ask for ([`coding-standards.md`](../engineering/coding-standards.md#dependencies-and-comments)) |
| Ports with an adapter | PostgreSQL repositories for every table; geocoding and place ideas (Geoapify) with a built-in city index; destination photos (Pexels, Wikipedia); AI (DeepSeek, with Claude Haiku as a dormant backup); object storage (S3-compatible); payments (Stripe); email (Resend over HTTPS, or SMTP); push notifications (Expo Push). Not yet: live exchange rates (a cost's rate is typed by the person; suggested plans use recorded reference rates) |
| Local services | PostgreSQL + PostGIS, S3-compatible storage (SeaweedFS), Mailpit (`compose.yaml`) |
| Deployment | Railway: `web`, `api` and `worker` built from `main`, PostgreSQL + PostGIS on a volume, a Railway Bucket ([ADR-0034](adr/0034-hosting-on-railway.md)) |

## Monorepo (pnpm + Turborepo)

The layout below is the target; the table above says what is there. The folder-by-folder guide is in [`../engineering/project-structure.md`](../engineering/project-structure.md).

```
apps/
  web/        Next.js App Router: marketing (SSG/SSR) + app under /app
  api/        Hono + @hono/zod-openapi (REST, OpenAPI contract)
  worker/     Scheduled jobs: housekeeping and emails
  mobile/     Expo (Android first, then iOS)
  mcp/        Remote MCP server (M12+)
packages/
  domain/       Pure TypeScript domain: entities, value objects (Money), rules. No I/O
  application/  Use cases (commands/queries), Zod schemas, authorization, ports
  db/           Drizzle schema + migrations (PostgreSQL + PostGIS)
  api-client/   Typed client generated from OpenAPI
  client-core/  View logic shared by the web and the apps
  tokens/       Design tokens (DTCG JSON → CSS vars / TS)
  ui/           Web component library (React Aria + Tailwind) + Storybook
  i18n/         ICU message catalogs + formatting helpers
  mailer/       Email adapters (Resend over HTTPS, SMTP) for the API and the worker
  storage/      S3-compatible storage adapter for the API and the worker
  push/         Expo Push adapter for the API and the worker
  config/       Shared TypeScript configuration
```

## Stack summary

| Concern | Choice | ADR |
|---|---|---|
| Language | TypeScript everywhere | 0002 |
| Web | Next.js (App Router): server-rendered pages and server actions that call the API | 0002, 0010 |
| API | Hono + Zod/OpenAPI (REST); mutations are one transaction with audit and idempotency | 0006, 0011 |
| DB | PostgreSQL 17 + PostGIS, Drizzle ORM | 0002 |
| Jobs | `apps/worker`: an hourly round behind a Postgres advisory lock (no queue, no Redis) | 0017 |
| Auth | Better Auth (email/password, Google, sessions; OAuth 2.1 provider later for MCP). The web app proxies the API so the cookie is first-party | 0005, 0010 |
| Map | MapLibre GL JS on Geoapify's hosted OSM vector tiles, recoloured at runtime; Natural Earth country shapes; Geoapify geocoding behind a port, with a built-in GeoNames city index | 0003 |
| Money | Integer minor units + ISO 4217, the conversion's provenance kept on each cost; prices in USD or BRL | 0004, 0023 |
| i18n | ICU messages, `next-intl` (web), `use-intl` (the Expo app) | 0008 |
| UI | React Aria Components + Tailwind v4 + tokens in `packages/ui`, Storybook; the app's screens use CSS modules on the tokens | — ([design-system](../design/design-system.md)) |
| Charts | Recharts, styled like shadcn/ui's charts | 0036 |
| Motion | CSS, GSAP (the landing's scrolling), open-bot-avatar (Pip) | — |
| AI | DeepSeek behind `AiPort` (`fetch`, JSON mode), change lists validated with Zod; Claude Haiku as a dormant backup | 0007, 0016, 0022 |
| Media | Uploads in S3-compatible storage (a Railway Bucket; SeaweedFS locally), served behind the API; destination photos hotlinked from Pexels and Wikimedia | 0014, 0038 |
| Email | An `EmailPort` with a Resend adapter (HTTPS) in production and SMTP (Mailpit) locally | 0012 |
| Payments | Stripe behind `PaymentsPort`: hosted checkout, portal and webhooks | 0019, 0023, 0033 |
| Errors and analytics | Sentry, PostHog, Plausible and the Meta Pixel, each off until configured; the Pixel and PostHog's cookie only with consent | 0018, 0021 |
| Tests | Vitest, fast-check, Playwright, axe-core | — ([testing-strategy](../engineering/testing-strategy.md)) |

## Deployment shape (executed in M11)

Containers `web`, `api` and `worker` run on Railway ([ADR-0034](adr/0034-hosting-on-railway.md)), alongside PostgreSQL + PostGIS on a volume; only `web` is public, and the API is reached over Railway's private network. The database's daily backups and a restore test are not confirmed in the repository yet ([current state](../agents/current-state.md)). Media lives in a Railway Bucket. All configuration comes from environment variables, and secrets live in Railway's service variables. Dockerfiles exist from M2, so local and production stay close.
