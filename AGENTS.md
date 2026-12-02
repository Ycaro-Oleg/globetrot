# AGENTS.md

This is the entry point for every coding agent working on Globetrot (Codex, Claude Code, others) and for humans who want the short version. It is deliberately brief. Details live in `docs/`, which is the **single source of truth**. If this file and a doc disagree, the doc wins: fix this file.

## 1. What Globetrot is

A global travel-planning app with a social layer. The flagship feature is the **interactive world-map board**: pins, airmail routes and destination cards; the trip workspace sets the trip's document beside the map ([ADR-0035](docs/architecture/adr/0035-trip-workspace.md)). Around it sit a multi-currency budget and savings plan, an **optional** AI companion (Pip, a mini chat over the map and the trip screens) that only proposes reviewable change lists, a digital passport with stamps, a community (built, off until `FEATURE_COMMUNITY` is on) and, later, a 100-rank progression system and an MCP server.

Lifecycle: Dream → Discover → Plan → Save → Unlock → Explore → Remember → Share.
Vision: [`docs/product/vision.md`](docs/product/vision.md) · MVP scope: [`docs/product/prd.md`](docs/product/prd.md)

## 2. Product constraints you must respect

1. **Global-first i18n.** `en` and `pt-BR` are required from day one. Never hardcode user-facing text in components; use message catalogs. See [`docs/architecture/i18n.md`](docs/architecture/i18n.md).
2. **USD is the default currency, with one exception:** Brazilian Portuguese *starts* in reais, and Globetrot's own prices always follow the language ([ADR-0043](docs/architecture/adr/0043-trip-cost-estimates-and-starting-currency.md)). The person's choice always wins, and currency is never inferred from language, country or nationality anywhere else. Money is integer minor units plus an ISO 4217 code, and every conversion records its rate and source. See [`docs/architecture/money.md`](docs/architecture/money.md).
3. **AI is optional.** Every feature must be fully usable manually. AI output is a structured proposal that the user previews and applies, and it can be undone. The AI never invents bookings, prices, availability or entry rules.
4. **Map actions always have a non-map path**: list, search or form. Every drag-and-drop has a keyboard alternative.
5. **Accessibility target: WCAG 2.2 AA** in light and dark themes. Never encode status by colour alone.
6. **Honesty.** Estimates are labelled as estimates. The passport is decorative, never an official document. A visit is never shown as "verified" without a real mechanism.
7. **Pricing is approved** ([ADR-0019](docs/architecture/adr/0019-plans-trial-and-pip-credits.md), changed by [ADR-0023](docs/architecture/adr/0023-free-plan-trip-pass-and-prices-in-reais.md) and [ADR-0033](docs/architecture/adr/0033-pricing-adjustments-before-launch.md)): a 7-day free week, then a free plan with one active trip; Explorer and Voyager; a trip pass; Pip credits; prices in reais for people whose currency is BRL. Prices come from the domain (`PLAN_PRICES`, `PLAN_TERMS`, `TRIP_PASS` and the top-ups in `packages/domain/src/billing.ts`), never from components. No real Stripe charges until the owner switches on live keys.
8. **Security basics.** The actor comes only from the verified session, never from a request field. Another user's data is answered as "not found". Secrets, tokens, passwords and personal data never go into logs, audit events, tests, docs or handoffs. See [`docs/product/business-rules.md`](docs/product/business-rules.md#accounts-and-sign-in) and [ADR-0011](docs/architecture/adr/0011-idempotency-audit-and-units-of-work.md).

Full rules: [`docs/product/business-rules.md`](docs/product/business-rules.md)

## 3. Repository map

| Path | What |
|---|---|
| `docs/` | Canonical knowledge. Index: [`docs/README.md`](docs/README.md). Vocabulary: [`docs/glossary.md`](docs/glossary.md) |
| `docs/agents/` | Current state, the playbook (issue to merged PR), context map, handoff convention |
| `docs/architecture/adr/` | Architecture Decision Records. Read the ones relevant to your task |
| `design/reference/claude-design-v1/` | The v1 HTML prototype + design handoff (tokens, components, behaviour). A **reference**, not production code. The visual direction is now design handoff v2 (kept outside the repository), as built in [`docs/design/design-system.md`](docs/design/design-system.md) |
| `apps/*`, `packages/*` | pnpm + Turborepo monorepo (Node 24, pnpm 10). Layout, conventions and commands: [`docs/engineering/project-structure.md`](docs/engineering/project-structure.md) |
| `apps/web/PRODUCT.md`, `apps/web/DESIGN.md` | The web app's product and design context for UI work (the impeccable design tooling reads them). `apps/web/AGENTS.md` adds notes for the web app |
| `.env.example` | Local defaults for every setting. Reference: [`docs/engineering/configuration.md`](docs/engineering/configuration.md) |

## 3b. Speed first (the owner's standing preference)

The owner wants a finished product soon: **code and execution over planning**. Work like this:

- **Start coding fast.** Read only what the change touches (3 to 5 files, the issue's acceptance criteria, the one doc that owns the area). Do not write plans, option lists or long summaries before acting; decide, build, show.
- **Run everything natively** (Node 24, pnpm; see [`local-development.md`](docs/engineering/local-development.md#the-fast-loop)), not through Docker. While working run only the package you touch; before a PR run `pnpm format:check`, `pnpm check` and, for screens, `pnpm verify:web` (the full list is in the [playbook](docs/agents/playbook.md#3-verify-before-you-open-the-pr)).
- **Keep the ceremony small.** Short PR descriptions (what, why, what you ran, what you did not). One question at a time, only when blocked. Do not re-explain decisions already taken.
- **Batch.** Prefer one focused PR that finishes a feature end to end over many tiny ones, and fix what the checks find in the same push.
- **Quality does not drop for speed:** tests for new behaviour, both locales, axe in both themes, docs updated, CI green. Speed comes from fewer words and faster tooling, not from skipping checks.

## 4. How to start a session (context rehydration)

1. Read this file.
2. Read [`docs/agents/current-state.md`](docs/agents/current-state.md) to find the active milestone, open work, what only the owner can unblock, and known gaps. Skim [`docs/agents/playbook.md`](docs/agents/playbook.md) for the procedure and the pitfalls.
3. Use [`docs/agents/context-map.md`](docs/agents/context-map.md) to choose **only** the docs relevant to your task type.
4. Read the GitHub issue you are working on (acceptance criteria are the contract). Work the owner asks for in chat may have no issue: then the request is the contract.
5. If there is a handoff on the issue or PR, read it. See [`docs/agents/handoff.md`](docs/agents/handoff.md).
6. Open only the source files you need. Don't read all of `docs/`.

## 5. Workflow

Full details: [`docs/engineering/git-workflow.md`](docs/engineering/git-workflow.md)

- Branches: `main` (release-ready; production on Railway deploys from it), `develop` (integration), `feature/issue-<n>-<slug>`, `fix/issue-<n>-<slug>` (`feature/<slug>`, `fix/<slug>` for work the owner asks for without an issue), `docs/<slug>`, `chore/<slug>`, `spike/issue-<n>-<slug>`, `hotfix/<slug>`.
- Branch from `develop` and open a PR into `develop`. Only release PRs (`develop` → `main`) and hotfixes (`hotfix/<slug>`, from `main`) target `main`: see [releases](docs/engineering/git-workflow.md#releases).
- **Never push directly to `main` or `develop`.** Protection is by convention plus CI, not by a GitHub setting, so it depends on you.
- One issue (or one request from the owner) → one focused branch → one reviewable PR. Don't mix unrelated changes.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `feat(budget): …`, `fix(map): …`, `docs: …`, `chore: …`.
- **The owner approves every merge, in chat.** Open the PR, get every active CI job green, report what you verified and what you did not, then **wait for an explicit yes**. After it: squash-merge, delete the branch, close the issue manually (if there is one), confirm CI on `develop`. A merge into `main` (a release or a hotfix) deploys production. Full procedure: [`docs/agents/playbook.md`](docs/agents/playbook.md).

## 6. Definition of done

- The issue's acceptance criteria (or the owner's request) are met.
- Code follows [`docs/engineering/coding-standards.md`](docs/engineering/coding-standards.md).
- Tests are added or updated per the issue and [`docs/engineering/testing-strategy.md`](docs/engineering/testing-strategy.md). Lint, typecheck and tests pass locally and in CI. Anything you did not run or could not check (screen readers, real devices, real providers) is **said so in the PR**, never implied.
- User-facing strings exist in **both** `en` and `pt-BR`.
- **Canonical docs are updated** whenever a business rule, contract, architecture decision, setting or convention changes ([which doc for which change](docs/agents/playbook.md#which-docs-to-update)). If the decision is significant, write a new ADR. `pnpm docs:check` passes.
- The PR description includes the handoff section.
- `docs/agents/current-state.md`, `docs/product/progress.md` and (if a milestone moved) `docs/product/roadmap.md` are updated in the PR when it changes the project state, so `develop` is never out of date.
- **After every release**, a `docs: record release vX.Y.Z` PR audits the agent and design docs and makes each one current, this file included ([the list](docs/agents/playbook.md#which-docs-to-update); the owner's rule since 2026-11-30).

## 7. Architecture boundaries

- Business rules live in `packages/domain` (pure, framework-free) and `packages/application` (commands and queries with authorization, idempotency and audit).
- Web, mobile, the Pip companion, the future MCP server, background jobs and admin tools all call the **same** application commands and queries.
- UI components never contain business rules. Adapters (Stripe, AI, geocoding, FX, storage, email) sit behind ports.
- Stack and rationale: [ADR-0002](docs/architecture/adr/0002-monorepo-and-stack.md).

## 8. Commands you will need

```bash
pnpm install                                   # Node 24 and pnpm 10 (see docs/engineering/local-development.md if the host has another Node)
pnpm services:up                               # Postgres + PostGIS, S3 storage, Mailpit (needed for integration tests and the apps)
pnpm --filter @globetrot/db migrate            # apply database migrations
pnpm dev                                       # web :3000, api :4000, worker
pnpm check                                     # docs:check, then lint, typecheck and unit tests (Turborepo caches)
pnpm format:check && pnpm turbo run lint typecheck test build   # what CI's first job runs, with docs:check
pnpm test:int                                  # integration tests (real Postgres and Mailpit)
pnpm verify:web                                # builds the web app, then checks its screens in a real browser (axe, keyboard)
pnpm api:generate                              # after changing an API route or schema (rewrites the OpenAPI file and typed client)
pnpm docs:check                                # links, anchors, repository paths, the indexes and context map, settings, contract, schema, catalogs
```

Screens, account flows and `proxy.ts` need `pnpm verify:web`; the journeys (sign-up to a trip, then the non-map path, the trip workspace and the budget) are `pnpm --filter @globetrot/web test:e2e` (CI's `E2E (Playwright)` job). The full list, and what to run for which change, is in the [playbook](docs/agents/playbook.md#3-verify-before-you-open-the-pr).

## 9. Ask the human before

- Changing a business rule, pricing, the stack, or anything already decided in an ADR.
- Adding a heavy dependency, or a library that overlaps one already chosen.
- Creating many issues, changing milestones, or any GitHub settings.
- Anything that deploys, charges money, sends email to real people or publishes content.
- Merging a PR (see section 5), closing or creating milestones, and choosing a provider or account on the owner's behalf.
- Marking something done that depends on the owner (credentials, a review, a decision): list it under "Owner-dependent items" in `current-state.md` instead.

## 10. Never

- Commit secrets, credentials, private keys, `.env` files or real user data, including in docs and handoffs.
- Use the public Nominatim API or public OSM tile servers in the product.
- Hardcode prices, currencies or user-facing copy in components.
- Activate Stripe live mode, or change prices without the owner.
- Rewrite history on shared branches (`main`, `develop`).

## 11. Language policy

Docs, code, identifiers, commits, issues and PRs are in **English**. User-facing copy lives in message catalogs (`en`, `pt-BR`, …). The product owner communicates in Brazilian Portuguese, so agents should reply to them in pt-BR. See [ADR-0001](docs/architecture/adr/0001-documentation-and-language-policy.md).
