# 0028. Public itineraries and the progress card for stories

- Status: Accepted (part of the gap plan the owner approved on 2026-11-26)
- Date: 2026-11-27

## Context
Globetrot had no way to be found: the landing is one page, shared trips are private links that search engines must not list, and nothing gave a person a reason to post their progress. Travel planning is searched ("roteiro Japão 12 dias", "quanto custa ir para Portugal"), and saving for a trip is something people like to show.

## Decision
- **Public itinerary pages** built from the curated catalog (ADR-0020): `/roteiros/{slugPt}` in Portuguese and `/itineraries/{slug}` in English, one per suggested destination. Each shows the reference plan (every stop at its usual nights, everything the person might like), the experiences with the ones few people know marked, how to get from one stop to the next, the typical cost per person on a budget and in comfort with the research date, what to set aside each month to go in 6 or 12 months, and "Make this trip mine", which opens the landing's planner with the destination picked (`/?plano={id}#planner`).
- **Language by address, currency by choice:** the address decides the language (the content carries `lang`); prices are in US dollars until the visitor picks another currency on the page (`?moeda=` / `?currency=`), converted at the recorded reference rate with its source stated. Never inferred.
- **Indexable:** each page has a canonical address, `hreflang` alternates, its own social image, and is listed in the sitemap in both languages. Shared trips stay unlisted.
- **Progress card:** `/t/{slug}/story` draws a 1080×1920 image from a trip's public link: the title, the route, how much is left (only when the owner shows amounts on the link, otherwise the percentage) and the month it is ready. The owner downloads it from the trip's page next to the link.
- Every amount stays labelled as a typical range, never a quote.

## Later changes
- 2026-12-01, #198: each itinerary opens with the destination's photo (the app's own copy, loaded first) and its credit, in the page's language ([research note](../../product/research/suggested-plans.md#images)).

- 2026-12-02: **what a trip costs from a city**, `/quanto-custa/{cidade}-{destino}`, in Portuguese and reais only: 22 routes chosen by hand (`COST_ROUTES`), not every pair, so none is filler. Each shows the calculator's own estimate with the way there, line by line, by length and comfort, and leads to the calculator with both places picked (`/?plano={id}&de={city}#planner`). The Portuguese itineraries link to them, and their share image shows reais.

## Alternatives considered
- **A blog or hand-written guides:** slower to keep honest than pages generated from the same researched catalog the product uses.
- **Making shared trips indexable:** they are personal; the owner shares them with people, not with search engines.

## Consequences
- Each destination added to the catalog gets two indexable pages for free.
- The progress card needs the trip's public link to be on; turning the link off stops the image too.

## Later changes
- 2026-12-02 ([ADR-0043](0043-trip-cost-estimates-and-starting-currency.md)): `/roteiros` pages start in reais; `/itineraries` pages still start in US dollars, and the switch still wins.
- 2026-12-21, the owner's request: **"Where can I go?"**, `/pra-onde-da` and `/where-can-i-go`, both in the sitemap. The world map coloured by when each country is affordable for what someone saves a month, with the same answers in lists. It adds no figures of its own: suggested destinations use the planner's sum and other countries their cost level (`whereCanIGo` in the domain). The answers are in the address, so each has its own link preview and story image; they are kept out of analytics. Countries under a serious travel warning are never suggested ([rules](../../product/business-rules.md#where-can-i-go)).
