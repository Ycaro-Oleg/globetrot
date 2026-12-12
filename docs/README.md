# Globetrot documentation

This folder is the canonical source of project knowledge. Each doc owns one topic: link to it, don't copy it. When code changes a rule, a contract or a convention, update the owning doc in the same PR (the table in [`agents/playbook.md`](agents/playbook.md#which-docs-to-update) says which), and after every release audit the agent and design docs so they stay current. `pnpm docs:check` verifies links, anchors, repository paths, this index, the ADR index, the context map and the settings reference, and that every API operation, table, migration and catalog namespace is described in its owning doc.

Agents: don't read everything. Use [`agents/context-map.md`](agents/context-map.md) to choose what you need.

## Index

### Agents
- [`agents/current-state.md`](agents/current-state.md): where the project is, what exists, open work, owner-dependent items, known gaps, next steps. **Read first.**
- [`agents/playbook.md`](agents/playbook.md): how to take an issue to a merged PR, how to verify, which docs to update (after a release too), the owner's rules and pitfalls that already cost time.
- [`agents/context-map.md`](agents/context-map.md): which docs to read for each task type.
- [`agents/handoff.md`](agents/handoff.md): handoff convention and the end-of-session checklist.
- [`glossary.md`](glossary.md): the words this project uses, and what each means.

### Product
- [`product/vision.md`](product/vision.md): vision, audience, differentiators, lifecycle.
- [`product/prd.md`](product/prd.md): MVP scope, feature classification, acceptance criteria.
- [`product/business-rules.md`](product/business-rules.md): authoritative business rules (accounts, currency, trips, budget, savings, stamps, AI, privacy).
- [`product/roadmap.md`](product/roadmap.md): milestones, status, dependencies, exit criteria.
- [`product/progress.md`](product/progress.md): each PRD feature, what is built, what is left, issues and docs.
- [`product/research/usability-01.md`](product/research/usability-01.md): the protocol for the prototype usability test (#8). No sessions have been run.
- [`product/research/suggested-plans.md`](product/research/suggested-plans.md): where the suggested plans' cost ranges come from (sources and research date).

### Design
- [`design/design-audit.md`](design/design-audit.md): review of the Claude Design v1 prototype (Preserve / Refine / Replace / Add) and what has been resolved.
- [`design/design-system.md`](design/design-system.md): tokens, components, motion, accessibility, responsive models, patterns first used by the account screens.
- [`design/missing-screens.md`](design/missing-screens.md): specs for the screens the prototype lacks (#7, closed on 2026-11-13), and how each was built.
- [`design/pip-character.md`](design/pip-character.md): the brief for Pip's illustration and states (#9, awaiting approval).
- Reference prototype: [`../design/reference/claude-design-v1/`](../design/reference/claude-design-v1/) (v1; the visual direction is now design handoff v2, as built in the design system).
- The web app's product and design context: [`../apps/web/PRODUCT.md`](../apps/web/PRODUCT.md) and [`../apps/web/DESIGN.md`](../apps/web/DESIGN.md), read by the impeccable design tooling.

### Architecture
- [`architecture/overview.md`](architecture/overview.md): stack, layers, what exists today, deployment shape.
- [`architecture/domain-model.md`](architecture/domain-model.md): bounded contexts, entities, relationships, application-layer conventions.
- [`architecture/money.md`](architecture/money.md): money, currencies, exchange rates.
- [`architecture/data-model.md`](architecture/data-model.md): database conventions, the schema reference (every table), migrations, extensions, integration testing.
- [`architecture/i18n.md`](architecture/i18n.md): languages, locales, formatting, message catalogs, the web integration, emails.
- [`architecture/api-contracts.md`](architecture/api-contracts.md): the `/v1` API: actor, problem+json errors, every operation, idempotency, audit, how to add an operation, the typed client.
- [`architecture/authentication.md`](architecture/authentication.md): sessions, the web proxy and first-party cookie, email verification and recovery, the account screens, redirect rules, rate limits, error codes.
- [`architecture/adr/`](architecture/adr/README.md): Architecture Decision Records (0001 to 0045).
- [`architecture/spikes/maplibre.md`](architecture/spikes/maplibre.md): the map stack spike (#2). [`places.md`](architecture/spikes/places.md): places search on GeoNames + PostGIS (#3). [`geocoding.md`](architecture/spikes/geocoding.md): managed geocoding evaluation (#4, open).

### Engineering
- [`engineering/mobile.md`](engineering/mobile.md): the Android and iOS app: stack, screens, running it, settings, EAS builds, store releases.
- [`engineering/store-release.md`](engineering/store-release.md): the store listings (en, pt-BR), the Data safety and App Privacy answers, assets and the order of a first release.
- [`engineering/git-workflow.md`](engineering/git-workflow.md): branches, issues, PRs, commits, required checks, merge rules, releases.
- [`engineering/project-structure.md`](engineering/project-structure.md): monorepo layout, what is in each app and package, commands, Docker images.
- [`engineering/configuration.md`](engineering/configuration.md): every environment variable, who reads it, what production requires.
- [`engineering/local-development.md`](engineering/local-development.md): local services, `.env`, running the apps, troubleshooting.
- [`engineering/analytics.md`](engineering/analytics.md): the product events, keeping the team's traffic out (`?interno=1`, admin accounts), what the visitor count means, and the pre-sales PostHog dashboard.
- [`engineering/launch-runbook.md`](engineering/launch-runbook.md): putting Globetrot in production (Railway services, required settings, first deploy, smoke test) and the owner's launch decisions. Production is live on Railway at globetrot.com.br.
- [`engineering/coding-standards.md`](engineering/coding-standards.md): TypeScript, naming, architecture boundaries, money/dates/copy, errors, config, React, dependencies.
- [`engineering/testing-strategy.md`](engineering/testing-strategy.md): test layers, what each change must test, deterministic tests, coverage, flaky tests.
- [`engineering/qa-mvp-rc.md`](engineering/qa-mvp-rc.md): the M8 performance and accessibility QA (2026-12-01): how `pnpm --filter @globetrot/web perf` measures, the before and after numbers, what was fixed and what stays open.
- [`engineering/m3-foundation-breakdown.md`](engineering/m3-foundation-breakdown.md): the M3 plan (complete), the dependency table and the PR that delivered each slice. A model for breaking down a milestone.

### Integrations
- [`integrations/stripe.md`](integrations/stripe.md): commercial architecture: plans, credits, trip passes, Checkout, the Customer Portal and webhooks (built; off until the `STRIPE_*` settings are set).
- [`integrations/revenuecat.md`](integrations/revenuecat.md): store purchases in the phone apps (RevenueCat, Google Play, App Store), product ids and how the owner switches them on, ADR-0042.
- [`integrations/mcp.md`](integrations/mcp.md): external MCP server (planned, M12+).
- [`integrations/photos.md`](integrations/photos.md): destination photos from Pexels (key; new keys are paused) and Wikipedia (no key), ADR-0038.

## Docs that will be added when they have content

`integrations/ai-companion.md`. `infrastructure/*` (M11). `product/user-flows.md`. Don't create empty placeholders. Until then: Pip's providers are in ADR-0016 and ADR-0022, pricing in ADR-0019, ADR-0023 and ADR-0033, data export and deletion in ADR-0015, and production on Railway in the launch runbook and ADR-0034.
