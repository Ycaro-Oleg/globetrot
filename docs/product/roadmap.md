# Roadmap

Each milestone maps to a GitHub milestone. Issues for a milestone are created when the previous one nears completion, roughly 10–15 at a time, never dozens in advance. M0 to M8 and "Native apps (Expo)" exist on GitHub (M0 and M2 to M7 are closed); the work started early on M9 and later, and most launch issues since #188, have no GitHub milestone. Live status: [`../agents/current-state.md`](../agents/current-state.md). Per-feature progress: [`progress.md`](progress.md).

| # | Milestone | Status | Exit criteria | Depends on |
|---|---|---|---|---|
| M0 | Product Foundation | **Complete** (the GitHub milestone closed on 2026-12-01) | Vision, PRD, business rules, design audit, ADRs 0001–0009, agent docs merged | — |
| M1 | Design System & Spikes | **Open for two owner items**: the usability test (#8) and the Pip brief's approval (#9); everything else is closed (#4 and #6 on 2026-12-01) | Tokens v1.1 (USD, fixed contrast). Storybook with primitives. **MapLibre spike** meets its metrics. Places spike meets its metrics. Usability test of the prototype run (5 beginners, en + pt-BR) | M0 |
| M2 | Engineering Foundation | **Complete** (closed on 2026-11-07) | pnpm/Turborepo monorepo, CI (lint, typecheck, unit, integration; E2E arrives in M3), local Docker Compose, `packages/domain` with Money/FX and savings rules ported and tested | M0 |
| M3 | App Foundation | **Complete** (the GitHub milestone closed on 2026-11-30: all 13 issues done, Google sign-in confirmed in production) | Auth, i18n, preferences, responsive shell, themes, trip CRUD | M1, M2 |
| M4 | Travel Workspace & Map | **Complete** (the GitHub milestone closed on 2026-12-01; map board v2, #75; the trip workspace's map). Outside the exit criteria, still open: state outlines, drag-to-reorder by touch, the real-device test (owner) | Full board, stop panel, mobile sheet, city search | M3 |
| M5 | Itinerary & Checklists | **Complete** (the GitHub milestone closed on 2026-12-01: the itinerary in the trip workspace, checklists, readiness stamps that are never taken back and are celebrated where they are earned). Later: times of day, costs per place | Days, accessible drag-and-drop, checklists, readiness stamps | M4 |
| M6 | Budget & Savings | **Complete** (the GitHub milestone closed on 2026-12-01: budget, per-stop costs, savings answer, money charts). Later: a rates source, editing a cost in place, totals by stop on the screen | Expenses, FX, savings plan, answer sentence | M3 (in parallel with M5) |
| M7 | Pip v1 | **Complete** (the GitHub milestone closed on 2026-12-01; behind `FEATURE_PIP`, on in production, [ADR-0016](../architecture/adr/0016-pip-on-deepseek.md)). Later: golden prompt tests against the live model; the final art (#9, in M1) | AIProposal, change list, apply/undo, cost limits, feature flag | M4–M6 |
| M8 | Landing & MVP RC | **Open for the closed beta** (owner; no agent issue open). Done in code: the landing (#74), example trips, destination images (#198), the Terms and Privacy (#213), the automated accessibility checks (axe, WCAG 2.2 target size on the maps, #206), the performance and accessibility QA of 2026-12-01 ([`qa-mvp-rc.md`](../engineering/qa-mvp-rc.md): the trip's page and the budget no longer shift when they load; the map board on a phone still does, CLS 0.31). Left: the owner's copy and visual review, a Lighthouse run on the deployed site, the closed beta | Landing (i18n, pricing: a mock until the pricing was approved in ADR-0019), example trips, accessibility and performance QA, closed beta | M3–M7 |
| M9 | Passport & Identity | **Started** (commemorative visas, the passport screen, the profile) | Account passport, place stamps, profile | M8 |
| M10 | Commercial | **Started** (pricing approved; plans, entitlements, Checkout and the customer portal built and off until the owner's Stripe settings; NFS-e not started) | Approved pricing, Stripe sandbox, entitlements, customer portal, NFS-e integration | Pricing decision |
| M11 | Production Readiness | **Started** (live on Railway; account data export and deletion built; monitoring wired, off until its keys) | Railway ([ADR-0034](../architecture/adr/0034-hosting-on-railway.md)), backups and restore test, monitoring, security review, account data export and deletion | M8 |
| M12+ | Social → Ranks → Native apps (Expo) → MCP | **Social started early** (the v2 community, at the owner's request, [ADR-0013](../architecture/adr/0013-community.md)); **native apps pulled forward on 2026-11-30 and in progress** (milestone "Native apps (Expo)": #235 and #236 closed, push notifications built in #252 for #237; #237 to #240 open; [ADR-0039](../architecture/adr/0039-native-clients-bearer-sessions.md), [ADR-0040](../architecture/adr/0040-push-notifications.md)); ranks and MCP not started | Each scoped when started | M9–M11 |

## What M1 and M3 contain

### M1: Design System & Spikes (GitHub issues #2 to #9)

| Issue | What | State |
|---|---|---|
| #2 | MapLibre spike | Done: go, with conditions. Real-device frame rate pending (owner) |
| #3 | Places spike (GeoNames + PostGIS) | Done: go |
| #4 | Managed geocoding evaluation | Done: closed on 2026-12-01. The comparison is in [`geocoding.md`](../architecture/spikes/geocoding.md), the owner chose Geoapify (ADR-0003) and the adapter is built (#86, #115). A measured quality benchmark and the data-processing review (DPA) with Geoapify stay with the owner |
| #5 | Tokens v1.1 | Done |
| #6 | Storybook and core primitives | Done: closed on 2026-12-01. Eleven components in `packages/ui` with stories in both themes and languages, unit tests and the axe check with keyboard checks in CI. A screen-reader pass still needs a person ([current state](../agents/current-state.md#known-gaps-and-debt), "Not verified by a person") |
| #7 | Missing-screen specs (trip list, language and region, multi-currency expense) | Done: approved by the owner and closed (2026-11-13) |
| #8 | Usability test of the prototype | Open: protocol ready; five real sessions needed |
| #9 | Pip character brief | Open: draft ready; owner approval pending |

### M3: App Foundation (issues #50 and #52 to #63)

Complete: every issue is done and the GitHub milestone closed on 2026-11-30. Breakdown, dependency table and reasoning: [`../engineering/m3-foundation-breakdown.md`](../engineering/m3-foundation-breakdown.md).

| Issue | What | State |
|---|---|---|
| #50 | Locale integration in the web app | Done |
| #52 | Database migration foundation | Done |
| #53 | Auth server and sessions | Done |
| #54 | Email verification and recovery | Done |
| #55 | Google sign-in | Done (the owner confirmed it works in production on 2026-11-30) |
| #56 | Authenticated API, actor, typed client | Done |
| #57 | Sign-up, log-in and recovery screens | Done |
| #58 | Preferences persistence | Done |
| #59 | Responsive authenticated shell | Done |
| #60 | Theme and motion preferences | Done |
| #61 | Trip persistence and operations | Done |
| #62 | Trip list and switcher | Done |
| #63 | First end-to-end and accessibility gate | Done |

### Before M4 (the map board) starts

M4 is complete (#75, closed on 2026-11-12, and the trip workspace's map; the milestone closed on 2026-12-01), so this table is the planning snapshot from before it, kept for its decisions; what is built is in [`progress.md`](progress.md). What is already decided, what is built, and what must be settled first, so planning M4 starts from facts. Plan M4 with the owner the way M3 was planned ([`../engineering/m3-foundation-breakdown.md`](../engineering/m3-foundation-breakdown.md) is the model): propose slices, reconcile with this table, create 10 to 15 issues only after approval.

**Built differently since the snapshot:** the tiles come from Geoapify's hosted service (no tile server of our own); place search is Geoapify on the server plus a built-in list of the GeoNames cities of 15 000 people or more inside the API (no `place` table, GeoNames import job or `pg-boss`); the country fills come from Natural Earth at 1:110m; the route is the stops in order with a way of travel per leg (no separate connections). M4's exit criteria are met in code.

| Topic | State |
|---|---|
| Map stack | Decided in [ADR-0003](../architecture/adr/0003-map-stack.md): MapLibre GL JS, Protomaps PMTiles served as z/x/y tiles, a DOM overlay for trip pins, our own places table seeded from GeoNames |
| Spike code | Throwaway, **not merged**. It lives on the branches `spike/issue-2-maplibre-poster-style` (poster style, overlay, crosshair) and `spike/issue-3-places-geonames` (import and benchmark SQL). Read the findings first: [`maplibre.md`](../architecture/spikes/maplibre.md), [`places.md`](../architecture/spikes/places.md) |
| Needs the owner | Real-device frame-rate test. The geocoder is chosen (Geoapify, #4 closed on 2026-12-01), the #7 reviews are done (2026-11-13) and the imagery source is decided ([ADR-0038](../architecture/adr/0038-destination-photos-pexels-and-wikipedia.md)) |
| Open technical decisions | Country-polygon source for the trip highlight (Natural Earth 10m or OSM admin level 2, decided in M4); where the tile server runs (a Railway service behind the CDN); first render must get under 2.5 s on 4G (3.4 s measured; fixes listed in the spike) |
| Needed from M3 first | The authenticated shell (#59) and the trip list (#62): the board lives inside a trip. The preferences and trips API exist |
| Data to add | A `place` table (PostGIS) with the GeoNames import as a worker job (so the worker gets its first real job and `pg-boss`), then stops, pins and connections (domain model: Trip Planning) |
| Rules already written | Stops, days, connections, stage and next steps in [`business-rules.md`](business-rules.md#trips); derivations built in `packages/domain/src/trip` |

## Notes

- A lightweight **preview environment** on Railway can be set up from M4, only for usability testing. It is not production.
- M5 and M6 can run in parallel.
- Pricing, regional pricing and plan limits are decided ([ADR-0019](../architecture/adr/0019-plans-trial-and-pip-credits.md), [ADR-0023](../architecture/adr/0023-free-plan-trip-pass-and-prices-in-reais.md), [ADR-0033](../architecture/adr/0033-pricing-adjustments-before-launch.md)).
- Account data export and deletion (LGPD/GDPR), listed under M11, is built ([ADR-0015](../architecture/adr/0015-account-export-and-deletion.md)); the append-only audit log is kept without personal data ([ADR-0011](../architecture/adr/0011-idempotency-audit-and-units-of-work.md)).
- The M2 milestone listed E2E in its exit criteria; the E2E job runs since #63 (`apps/web/e2e/journey.mjs`, and since #197 `apps/web/e2e/workspace.mjs`).
