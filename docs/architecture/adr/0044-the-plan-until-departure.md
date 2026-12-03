# 0044. The plan until departure

- Status: Accepted (the owner left the offer's decisions to the team on 2026-12-02)
- Date: 2026-12-02

## Context
Someone planning one trip got almost everything on the free plan, and what the trip pass sold most visibly, more Pip requests, is the part a plain AI chat replaces. A first trip fails over months, not on the day it is planned: a ticket is not bought, a document is forgotten. Today (ADR-0026) suggests tasks by phase, without dates, without remembering what is done, and it suggested a passport for a trip inside the person's own country.

## Decision
- **Dated steps:** `departurePlan` in the domain counts each step back from the trip's first day (from the passport 180 days before to saving the trip on the phone the day before). A date already past reads as "now". The dates are suggestions, never a rule, a price or someone else's deadline.
- **Only what fits:** steps for leaving the country (passport, entry rules, vaccines, insurance, cards, eSIM) are left out when every stop is in the person's home country. Without a home country, reais mean Brazil and US dollars mean the United States; when it cannot be told, the steps are shown. Today's suggestions follow the same rule.
- **Done is remembered** per trip in `departure_step`, for everyone on it. People who can edit the trip mark steps.
- **A paid tool:** the whole plan comes with a paid plan, the free week or the trip's pass, by the trip owner's rights, like offline reading and any number of people. The free plan sees what is done and the next step with its date, and how many wait. Nothing that was free became paid: Today's suggestions stay.
- **Where:** the trip's page (`departure-plan.tsx`), `GET /v1/trips/{id}/departure` and `PUT /v1/trips/{id}/departure/{step}`.

## Alternatives considered
- **Due dates on checklist items:** the checklist is the person's own free text; dates and reminders need keys the product knows.
- **Everything free:** then the pass keeps selling what a chat replaces.

## Consequences
- Reminder emails for pass holders can use the same steps and skip the ones done. They are not built.
- The phone app does not show the plan yet.

## Later changes
- 2026-12-02: with the plan built, the trip pass became the first offer on the landing and the plan page, and Voyager left the pages for new buyers (`offeredPlans`). Its prices, its checkout and its subscribers are unchanged.
- 2026-12-03: the reminder emails are built (`departure-reminders.ts`, the worker, migration `0042_departure_notice`). On a trip with a pass in force, when a step's suggested day comes and it is not done, the trip's owner gets one email with every step due and not written about yet, each step once. On by default, off in Settings (`departure_reminder`). Plans do not get them yet: they are part of what the pass adds.
- 2026-12-03: the pass is also offered in one line after the answer (`pass-offer.tsx`, on the Budget and under the plan until departure), because in the free week everything is open and nothing said what comes next.
