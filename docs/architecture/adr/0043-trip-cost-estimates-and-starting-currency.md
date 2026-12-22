# 0043. Trip cost estimates and starting currency

- Status: Accepted (owner decision, 2026-12-02)
- Date: 2026-12-02

## Context
The owner tried to plan a first trip (Fortaleza to São Paulo, never flown) as a customer and got stuck three times. The onboarding asks for a guess of the whole cost, which is the very thing a beginner wants to find out. No suggested destination is in Brazil. Every amount starts in US dollars, for a product whose first market is Brazil.

## Decision
- **Starting currency.** Whoever reads the site in Brazilian Portuguese, or visits from Brazil (the edge's `cf-ipcountry`), starts in reais; everyone else starts in US dollars (`startingCurrency` in `@globetrot/i18n`). It is the first value of the landing's calculator and prices, its social image and a new account's preferred currency. A public itinerary follows its address instead: reais in Portuguese, dollars in English. A currency the person picks always wins, and existing accounts keep theirs.
- **The onboarding's trip currency is the person's own**, not the destination's: people save in the money they earn.
- **Globetrot estimates the trip** instead of asking for a guess: the flight by distance, the stay, food, transport in the city, sights and a buffer, per person, each as a typical range with its research date and never a quote. The person can replace any line with a real price, or say they already know the total.
- **Outside the suggested destinations** the estimate uses a typical daily range by the country's cost level, wider and labelled as less precise.
- **Flights** are a typical range by distance, with a plain link to check the price on Google Flights. Globetrot has no live fares.
- **Brazilian destinations** join the catalog: São Paulo first, then Rio de Janeiro, Gramado, Salvador, Foz do Iguaçu and Maceió.

The first two points ship first; the estimate, the onboarding built on it and the destinations follow in their own changes, recorded below.

## Alternatives considered
- **Reais only from the country:** Brazilians abroad, behind a VPN or on an edge that reports no country would see dollars. Rejected.
- **Reais for everyone:** wrong for the English site. Rejected.
- **Live fares through an API:** a contract, a key and possibly a price per search, too slow for what is urgent. Not now.
- **Pip estimates any city:** the AI could invent prices (ADR-0020 already rejected it). Rejected.

## Consequences
- The language now decides a starting currency, which the rules used to forbid. Someone reading Portuguese in Portugal starts in reais and can switch.
- Typical ranges show outside suggested plans, so the country table needs the same dated research as the catalog.

## Later changes
- 2026-12-02: São Paulo is in the catalog, and lists in Portuguese show the destinations in Brazil first (`suggestedDestinationsIn`).
- 2026-12-02: the estimate is a pure function in the domain (`estimateTrip`, `packages/domain/src/suggest/estimate.ts`), with `adviseTrip` for someone who does not know what to pick. Its amounts have two significant digits, so they never look like a price, and each total is the sum of its lines. A destination up to 400 km away is reached by bus.
- 2026-12-02: the onboarding uses the estimate instead of asking for a guess. The total is still stored as the trip's one guess, so no table changed; keeping the lines is the next step.
- 2026-12-02: the landing asks where the person leaves from (optional, a built-in list: `HOME_CITIES`) and adds the way there to the plan; `POST /v1/trips/from-suggestion` takes the same `origin`.
- 2026-12-02: one calculation. A suggested plan is summed by the onboarding's own engine (`estimatePlan`), so São Paulo in four days from Fortaleza is the same amount on the landing and in the onboarding. The trip made from a plan stores its estimate in the trip's own currency, with no conversion record: the amount is a rounded estimate in that currency, not a converted price.
- 2026-12-02: the onboarding asks how many people are going (one to six). The total is the whole group's; two share a room or an apartment and four share a car or a ride. The room prices are the researched ones for one person, so a couple's room is approximate.
- **2026-12-02, after a usability test:** the calculator on the landing also offers "Somewhere else", which leads to sign-up and the first-trip flow, since that flow works out any city. When the money is not ready on time, "Move the trip to" offers the first day it is ready, in the month the answer names (it offered the month after). The first-trip progress bar has five parts, one per step.
- 2026-12-02: the trip keeps the estimate's lines, in a JSON column of the guess (`expense.guess_lines`) instead of the `trip_estimate` table first planned: the lines are only ever read with the guess. The Budget shows them and the totals by category count them. The rule that real costs come out of the guess did not change. `GET /v1/trips/{id}/budget` answers `guess.lines`, and `POST …/expenses` takes `guessLines`. Trips made before this keep one total.
- 2026-12-02: Rio de Janeiro, Gramado, Salvador, Foz do Iguaçu and Maceió are in the catalog. Their daily ranges are approximate: the sources disagree more than for São Paulo ([research](../../product/research/suggested-plans.md)).
- 2026-12-02: a real price that costs more than its line raises the trip's total, and the buffer is kept for costs with no line (the owner's decision). Before, the excess came out of the buffer and then of the other lines, so the total hid it. A guess with no lines keeps the old rule.
- **2026-12-02, the owner's decision after seeing dollars on the Portuguese page:** the currency follows the language alone. The country no longer counts (`startingCurrency(locale)`), and Globetrot's prices follow the language everywhere, checkout and emails included, instead of the preferred currency. Two faults caused it: the landing used the currency stored in a signed-in account, and switching the language kept the amounts already on screen. Where something is bought there is no currency switch; the landing's calculator keeps its selector. Accepted consequence: a reader can see the other currency's prices by switching the language, as they could before by changing their preferred currency.
- 2026-12-21: a flight between the Americas and Africa is measured through Lisbon, except to Angola and South Africa. The straight line made Accra cheaper than Bogotá from Fortaleza. It changes the onboarding's estimate for those trips too, so one trip keeps one total ([research](../../product/research/suggested-plans.md)).
