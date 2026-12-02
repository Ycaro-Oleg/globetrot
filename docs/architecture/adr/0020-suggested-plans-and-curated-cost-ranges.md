# 0020. Suggested plans and curated cost ranges

- Status: Accepted (owner decision, 2026-11-26)
- Date: 2026-11-26

## Context
The landing's "Can I go?" asked visitors for three numbers and did the arithmetic. It showed nothing of what the app does, and its answer was only as good as a stranger's guess. The owner wants the landing to plan a trip on the spot: stops, experiences worth it (including the ones few people talk about), how to move between stops, a cost estimate the app gives from what it recommends, and how much to save each month. Until now the rule was that the cost is always the person's own guess and Globetrot never shows typical ranges.

## Decision
- **Suggested plans are curated data in the domain** (`packages/domain/src/suggest/`): a few destinations, each with stops (reference nights, minimum nights, a priority), experiences tagged by what people enjoy (adrenaline, food, culture, nature, nightlife) and marked when few people know them, typical daily costs per city (stay, food, local transport) at two comfort levels, and the leg between consecutive stops.
- **Ranges are typical, per person and in whole US dollars**, researched from public listings on one date (`SUGGEST_RESEARCHED_ON`). The sources are in `docs/product/research/suggested-plans.md`. International flights are never included, and the plan says so.
- **`suggestPlan`** is pure. It keeps the stops that fit the days by priority, spreads the nights, picks the liked experiences (the ones few people talk about first), joins the legs around a dropped stop and sums a low–high range with a middle.
- **Experiences are only suggestions**: a name, why it is worth it and a typical cost. No booking, no contact, no availability, no live price.
- **Another currency** uses reference rates recorded with their source and date (ECB, via Frankfurter), as every conversion must. They only change how an estimate reads.
- **The rule changes** only for suggested plans: there, Globetrot shows its curated range as an estimate with the research date. Everywhere else the cost is still the person's own figure, and the person can replace the suggested one at any time.

## Alternatives considered
- **Pip estimates live for any destination.** It would cost money for every landing visitor and break the rule that the AI never invents prices. Rejected.
- **Keep the visitor's own numbers.** It shows nothing of the product. Rejected by the owner.

## Consequences
- The catalog must be kept fresh. Each review updates `SUGGEST_RESEARCHED_ON` and the research note, and the owner reviews new content before it ships.
- Only a few destinations exist at first. More are data, not code.
- "Save this plan" carries the estimate, the monthly amount, the currency and the chosen plan into sign-up through the existing plan-draft cookie. Creating the trip with its stops, places and estimated costs from the plan is the next step.

## Later changes
- #160: the next step is built. After sign-up, `/app/start` creates the trip from the saved plan (`createTripFromSuggestion`): its stops, nights and legs, the chosen experiences as spots, the estimate as the trip's rough guess (at the recorded reference rate when the trip is not in USD) and the monthly saving.
- 2026-12-02: the sum of a plan is the onboarding's, with a buffer and the last day's food, and the trip stores it in its own currency ([ADR-0043](0043-trip-cost-estimates-and-starting-currency.md)).
- #167 ([ADR-0028](0028-public-itineraries-and-story-card.md)): each destination also gets a public itinerary page in both languages.
- #172: five more destinations (eight in all) and `infra/scripts/draft-destination.mjs`, which drafts a new one for review.
- 2026-12-01, #198: each destination and each example trip has a photo from Wikimedia Commons (CC0, public domain, CC BY or CC BY-SA), recorded with its source, author and licence in `packages/domain/src/suggest/images.ts` and served by the app itself ([research note](../../product/research/suggested-plans.md#images)).
- 2026-12-02: São Paulo is the ninth destination, the first in Brazil. [ADR-0043](0043-trip-cost-estimates-and-starting-currency.md) extends typical ranges beyond the suggested plans.
- 2026-12-02, the owner's decision after a usability test: the trip made from the landing's plan opens on the trip's page (total and month), not the board, and its first stamps are recorded without the full-screen celebration.
- 2026-12-02: each destination carries the day it was researched (`researchedOn`), instead of one date for the whole catalog (`SUGGEST_RESEARCHED_ON` is gone). Where one note covers several trips, it gives the oldest date.
