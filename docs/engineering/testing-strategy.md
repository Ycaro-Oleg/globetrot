# Testing strategy

Tests are part of every issue's definition of done, and each issue states its testing requirements. This doc says which kinds of test exist, when each is required and how to write them. CI checks: [`git-workflow.md`](git-workflow.md#required-checks).

## Test layers

| Layer | Tool | What it proves | Where | Status |
|---|---|---|---|---|
| **Unit** | Vitest | Pure rules and helpers: domain, application, i18n, formatters | Next to the code, `*.test.ts` | Active |
| **Property-based** | fast-check (in Vitest) | Invariants over many generated inputs: arithmetic, rounding, allocation, date math, savings | Same files | Active |
| **Integration** | Vitest + local services | Adapters against real Postgres/PostGIS and SMTP (Mailpit), and S3 against the local SeaweedFS when it is up (skipped otherwise, as in CI). Run with `pnpm test:int` after `pnpm services:up`; each test gets a throwaway database ([`data-model.md`](../architecture/data-model.md#testing-against-a-real-database)) | `*.int.test.ts` in the adapter package | **Active** for `@globetrot/db` and `@globetrot/api` (CI job `Integration (Postgres)`, with Postgres and Mailpit as services); other adapters as they arrive |
| **Contract** | Vitest + OpenAPI/Zod | The committed OpenAPI file equals the one the app produces, the generated client types equal the file, and typed calls against real routes compile and pass | `apps/api` (`openapi.test.ts`, `*.int.test.ts`), `packages/api-client` (`contract.test.ts`) | **Active** since #56 |
| **Component** | Vitest with `react-dom/server`; Storybook + axe in Playwright | Markup and states in both locales (Vitest, `*.test.tsx`); every `@globetrot/ui` component's stories in both themes and locales, with axe and keyboard checks in a real browser (`packages/ui/scripts/check-a11y.mjs`) | `packages/ui`, `apps/web` | **Active**. The manual screen-reader and interaction review needs a person (owner; #6 closed on 2026-12-01 with the components delivered) |
| **Mobile** | Jest (`jest-expo`) + React Native Testing Library | The app's logic (auth calls, onboarding plan, offer prices, language) and screens queried by role and accessible name, in en and pt-BR. Native builds are checked on EAS and on a real Android phone ([`mobile.md`](mobile.md)) | `apps/mobile/src/**/*.test.ts(x)` | **Active** since #236 |
| **End-to-end** | Playwright | Critical journeys in a real browser, at desktop and phone viewports, in en and pt-BR | `apps/web/e2e/journey.mjs`, `apps/web/e2e/workspace.mjs` | **Active** since #63: sign-up to a trip, then (#197) the non-map path, the trip workspace and the budget (below) |
| **Accessibility** | axe (Storybook + Playwright) + manual WCAG 2.2 AA review | No automated violations, plus keyboard and screen-reader paths | With component, browser-check and E2E tests | Automated checks **active** in both themes and languages. The manual review (screen readers, real devices) has not been done (owner) |
| **Browser check of the web app** | Playwright + axe, against the built web app and a stand-in API | The account screens (every screen and state reachable, keyboard-only log-in, a failed submit announced and focused, safe redirects), the shell, the trip screens and the landing; axe in both themes and languages | `apps/web/scripts/check-auth-pages.mjs` (`pnpm verify:web`), CI job `Accessibility (axe)` | **Active** since #57 |
| **Performance** | Lighthouse CI budgets | Landing and board load and interaction budgets | CI | M8 |

The domain is pure, so most confidence comes from fast unit and property tests. E2E tests stay few and cover journeys, not every edge case. The first one is live (#63): `apps/web/e2e/journey.mjs` drives a real browser against the real web app, API, PostgreSQL and Mailpit (no stand-ins) at 1440 and 390 px wide in English and Portuguese, with axe on every page it visits and a keyboard-only pass. It starts the servers itself, needs no secrets and runs in about half a minute locally.

Since #197 the same run goes on to `apps/web/e2e/workspace.mjs`, on a fresh account per width and language, with axe on every state in **both themes** (day and red-eye, through the device's colour scheme):

- **The non-map path:** on the board, two stops are added through the place search and the route panel's "Add a stop", by keyboard only and without touching the map (countries, so no place provider is needed); they are saved in order and listed in the trip's document.
- **The trip workspace** (`/app/trip`): two places are added, put on day 1 and one moved to day 2 with the keyboard ("Move to": an arrow key alone moves nothing, Enter moves, Escape cancels, focus stays on the place, #255), the move is undone from the keyboard with focus back on the place, and the order survives a reload.
- **The budget:** a cost is added and the savings answer changes with it: no costs, then "set how much you can save", then "yes, by …" after one keyboard step of the monthly slider, then "you already have enough" once the whole cost is saved, kept after a reload.

The whole run takes about three minutes locally. Like any build, run it one at a time on a machine (`E2E_WEB_PORT` and `E2E_API_PORT` move it off ports a dev server uses; `E2E_ONLY=workspace` runs only the second file's journeys). Not covered: the board's map interactions themselves (out of scope, the non-map path is the point) and billing (#196).

## What each change must test

| Change | Required tests |
|---|---|
| Domain rule (new or changed) | Unit tests for every branch and edge case listed in `business-rules.md`, plus a property test when an invariant exists ("parts sum to the whole", "saving the suggested amount is on time"). Update the owning doc |
| Behaviour that mirrors the prototype | Assert against the shared fixture (`__fixtures__/japan-demo.ts`) and document any deliberate difference |
| Application command/query | Unit tests with fake ports, covering authorization (another user's resource is **refused**), validation errors and idempotent retries |
| Adapter (DB, S3, email, AI, Stripe) | An integration test against the local service or the provider's test mode. No live third-party calls in CI |
| API endpoint | The OpenAPI file regenerated (`pnpm api:generate`), a unit test over fake ports, and an integration test (anonymous, owner and another user; invalid input; the typed client) |
| Email or anything the API sends | An integration test that reads the message from Mailpit (language, link, expiry, single use), and a check that the logs hold no address, token or password |
| Anything that bundles (a Dockerfile, a new dependency in `api`, `tsup.config.ts`) | Build and start the image and call `/health`. Source-level tests do not show bundling problems |
| UI component | A story per state (empty, loading, error, filled), an interaction test for behaviour, and axe. Check both locales for text expansion |
| User flow | Playwright on desktop and a phone viewport, with a keyboard-only pass where the flow involves the map or drag-and-drop |
| Copy | Covered by the i18n catalog check (`pnpm lint`). Add a formatting test for new plural or select messages |
| Bug fix | A regression test that fails before the fix |

## Writing good tests

- **Deterministic:**
  - Inject time (`today: LocalDate`) and never read the clock in rules.
  - No network in unit tests.
  - Seed or control randomness. fast-check prints the seed and path of a failing case, so reproduce it with `fc.assert(property, { seed, path })` and keep the case as a regression example.
- **Know the equality you assert:** `toBe` uses `Object.is`, so `0` and `-0` differ (this already bit us once, in PR #19). Compare bigints with `toBe` and objects with `toEqual`. Normalize ICU no-break spaces before comparing formatted strings.
- **Test behaviour through public APIs** (`src/index.ts` exports and HTTP), not private helpers. Exceptions: small pure helpers that carry real logic (`divideHalfEven`).
- **One reason to fail per test.** Name tests as behaviour: `'refuses expenses that were not converted to the trip currency'`.
- **Fixtures** are realistic and minimal, live in `__fixtures__/` (excluded from coverage) and never contain real personal data.
- **Property tests:**
  - State the invariant in the test name.
  - Keep generated values within realistic bounds so runs stay fast.
  - Use `fc.pre` sparingly. Prefer generators that only produce valid input.

## Coverage

- `@globetrot/domain` enforces **≥ 95%** statements, branches, functions and lines in CI (`vitest.config.ts`). It was at about 97% statements and 100% branches and functions on 2026-11-08, so keep new domain code covered.
- Other packages have no hard gate yet. A coverage number is a smell detector, not a goal. A PR that lowers coverage of business logic must say why.

## Running tests

```bash
pnpm test                                  # all workspaces (Turborepo-cached)
pnpm --filter @globetrot/domain test       # one package (domain runs with coverage)
pnpm --filter @globetrot/domain exec vitest   # watch mode while developing
pnpm format:check && pnpm turbo run lint typecheck test build   # what CI's first job runs (plus docs:check; other jobs: test:int, the journey, axe)
pnpm --filter @globetrot/web perf          # lab performance of the built app (LCP, CLS, blocking time); not in CI
```

`perf` needs the same setup as the journey (PostgreSQL migrated, Mailpit, the web and API built) and is a tool, not a gate: timings move with the machine. See [`qa-mvp-rc.md`](qa-mvp-rc.md) for what it measures and the last results.

## Flaky tests

A flaky test is a bug. Fix it in the same PR if your change exposed it. Otherwise open an issue labelled `type:bug` and quarantine the test with `it.skip` plus a link to that issue. Never re-run CI until it goes green and merge.
