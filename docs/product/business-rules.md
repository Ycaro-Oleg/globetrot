# Business rules

This is the authoritative list. The prototype's executable spec is `design/reference/claude-design-v1/atlas/app-core.js`. Where this doc differs from the prototype, **this doc wins**. The differences are deliberate and are listed in [`../design/design-audit.md`](../design/design-audit.md).

## Locale and currency

- The user's **language**, **home country**, **nationality**, **time zone** and **preferred currency** are independent settings (Globetrot keeps no current location). None is inferred from another, with one exception: the currency someone starts with (below).
- **The site understands the person's language without asking** (the owner's decision of 2026-11-30). Someone who has not chosen a language sees the site in their browser's language (`Accept-Language`) when Globetrot has it. When the browser names no language Globetrot has, the country they are visiting from decides, if the hosting edge reports it: a Portuguese-speaking country (Brazil, Portugal, Angola, Mozambique, Cape Verde, Guinea-Bissau, São Tomé and Príncipe, Timor-Leste) gives Portuguese. Otherwise the site is in English. The detected language is not stored, so a later change of the browser's language applies, and besides the interface language it decides only the starting currency (below): never the home country or anything else.
- **A link preview is in Portuguese** (the owner's decision of 2026-12-21). The programs that draw the card of a shared link (X, WhatsApp, Facebook, Telegram, LinkedIn and others) have no language of their own, and Globetrot is shared in Brazil first. Whoever opens the link still sees the site in their own language. Pages that name their language keep it (below).
- **An explicit choice always wins and is kept:** the language switch on the public pages, a link that names its language (`?lang=pt-BR`, for ads and posts aimed at one language), and a signed-in user's stored language. The language switch changes the language of someone signed in too: it saves their stored language, which otherwise wins over anything detected. Pages that name their language keep it: a public itinerary is in the language of its address, and a shared trip's preview image is in its owner's language.
- **The language's currency** (the owner's decisions of 2026-12-02, [ADR-0043](../architecture/adr/0043-trip-cost-estimates-and-starting-currency.md)): Brazilian Portuguese goes with **reais**, English with **US dollars**, wherever the person is. Every price of Globetrot follows it (below), and so do the landing's examples, what its calculator starts in (it keeps its selector) and a new account's preferred currency. The **preferred currency** and each trip's currency stay the person's own: changing the language never changes them, and existing accounts keep theirs. Without any of this (an account with no settings row) the default is USD.
- Each trip has a **trip currency** (budgeting currency). It defaults to the user's preferred currency and can be changed. **In the onboarding** it starts in the person's preferred currency too, because people save in the money they earn, with a selector to pick another.
- Each expense keeps its **original currency and amount**. Totals are computed in the trip currency using a recorded exchange rate. See [`../architecture/money.md`](../architecture/money.md).
- No silent conversion: wherever a converted amount appears, its rate, source and date are available.
- The payment currency (what Stripe charges for a subscription) is unrelated to trip currencies.
- **Home city** is an optional setting: the city the person usually leaves from. In the onboarding it is picked from the city list (with its point), so the map shows it as the trip's starting point (a house and a dashed leg to the first stop; a one-stop trip is framed with both). Typed in settings it is a name only, and its point is cleared. Nothing else is derived from it.

## Onboarding (the first trip)

- **From the landing page:** the app plans a trip for anyone ([ADR-0020](../architecture/adr/0020-suggested-plans-and-curated-cost-ranges.md)): a curated destination, what the person enjoys, the days and how they travel give the stops and nights, the experiences worth it (the ones few people talk about first, suggestions only, never bookings or contacts), the legs, and a typical cost range per person from researched ranges (an estimate with the research date; the way there and back is included when the person picks where they leave from in a built-in list of cities); the savings rule answers when they can go at a monthly amount. “Save this plan” keeps the estimate (its middle), saved 0, the monthly amount, the currency picked there (one of the main currencies, USD first, shown at a recorded ECB reference rate) and the chosen plan in the `globetrot.plan_draft` cookie for 30 days so the savings step starts with the saved and monthly amounts after sign-up. Finishing onboarding clears it.

- **A plan from the landing skips the onboarding.** After sign-up, `/app/start` turns the saved plan into the person's first trip (`createTripFromSuggestion`): the plan's stops, nights and legs, its experiences as places (with the A→B→C route when every place is in town), its estimate (with the way there, when they said where they leave from, which also becomes their home city if they have none) as the trip's guess, in the trip's currency, and the monthly amount; then the trip's page opens, with its total and the month, and the draft is cleared (the owner's decision of 2026-12-02; it was the board). A trip limit sends the person to the plan page instead.
- Without a plan, five steps and the answer ([ADR-0043](../architecture/adr/0043-trip-cost-estimates-and-starting-currency.md), for someone who has no idea what a trip costs): where the person leaves from (optional, it gives the flight) and where to; the days (one tap for 3 to 15 days, or exact dates; without a choice, five days starting six months ahead, and when the money is not ready by then the answer offers to move the trip to the first month it is); how they sleep and get around; what the whole trip costs; what they can save; the answer. Home city and destination are picked from a list of every city of 15 000 people or more (GeoNames), as on airline sites. The dates are a calendar: the day the person leaves and the day they come back give the nights. Pip is not asked here: the app offers it (Pip's button and the "Ask Pip" links, while `FEATURE_PIP` is on); Settings has no Pip choice. Every step can be changed later, and nothing is charged.
- **Globetrot estimates the cost; it does not ask for a guess.** For everyone going (one to six people; the landing and the public pages always answer for one): the way there and back by distance (a bus up to 400 km; a flight between the Americas and Africa is measured through Lisbon, except to Angola and South Africa), the stay, food, getting around, sights and a tenth for surprises. Each line shows its typical range, and the total is the sum of the lines. **One trip has one total:** the landing's plan, the public itineraries, Discover and the onboarding add up the same way (`estimatePlan`, `estimateTrip`); a plan's sights are a typical day's, or its own when they cost more.
  - A group shares what it can: a room or an apartment for each two people, a car or a ride for each four; beds in a hostel, fares, food and sights are one each. Two people or more start on an apartment.
  - The stay (hostel, apartment, hotel) and the transport (public, ride apps, rental car) each start on a recommended choice with its reason: hostel and public transport, or an apartment from seven days on. Each choice shows the trip's total with it.
  - The person can type a real price over any line, or say they already know the total. Prices typed over the lines are dropped when the trip, a choice or the currency changes.
  - The screen says whether the figures were researched for the city or come from the country's cost level (less precise), gives the research date, and says it is not a quote. Without a place to leave from, the flight is left out and the screen says so. Without figures for the country or a rate for the currency, the person types the total.
  - The flight line links to a Google Flights search. It is a plain link, with no commission.
  - The total is stored as one cost with status `estimate` ("Whole-trip estimate"), marked as the trip's guess, in the trip's currency. Its lines are stored with it (`guess_lines`), by budget category; a total the person typed has none.
- In a researched city, the first stop starts with about two sights a day (at most ten, the best known first).
  - **The guess stands for the rest of the trip.** Real costs added later come out of it instead of adding on top. **With lines** (the estimate), each real cost comes out of its own line, never below zero: one that costs more than its line raises the trip's total by the difference, and the buffer stays for surprises (the owner's decision of 2026-12-02). So a 600 stay that really costs 900 raises the total by 300. **With no lines** (a total the person typed, and trips made before the lines existed), the budget counts the guess minus every other cost, never below zero: a 2,500 guess with 800 of flights still totals 2,500, and once real costs pass the guess the total follows them.
  - **The Budget shows the guess's lines** ("What is still an estimate") with what each still counts for, and each has a way to add its real price; the totals by category count the lines. A cost with no line (insurance, documents, shopping) comes out of the buffer, then adds on top. The way there is one line: a bus ticket comes out of an estimated flight, and the other way round. The lines always add up to what the guess still counts for.
  - The guess row says how much of it still counts, and that it can be removed once the real costs cover it. A trip keeps at most one guess.
- The answer uses the savings plan rule (below) on that total, the amount saved, the monthly amount and the day the trip starts.
- "Open my map" creates the trip through the same API as everything else: the trip (titled with the destination, starting on the chosen day, in the chosen currency), its first stop with the nights between the two dates when the place was found, the estimate cost and the savings; then the board opens. The place step also offers eight popular destinations as one-tap choices (built in, so they always give a real stop), and the city list is built in, so it never depends on a provider (the map's place search falls back to it too when the provider is not configured or not answering). Only a name that matches neither can be continued as typed, and that trip starts without a stop. The new trip's checklist starts with the suggested items in the person's language (documents, money, bookings, packing), which they can tick or remove. A trip within the country the person leaves from starts without the passport, visa and bank-abroad items. When the trip has a flight, someone who has never flown can tick a box to add the steps of a first flight.
- A signed-in person with no trip who opens the app lands on the onboarding, or on `/app/start` when a plan from the landing is saved.

## Accounts and sign-in

Implemented in #53, #54, #55, #57 and #58. Mechanics: [`../architecture/authentication.md`](../architecture/authentication.md); decisions: [ADR-0005](../architecture/adr/0005-authentication.md), [ADR-0012](../architecture/adr/0012-email-delivery-and-verified-sign-in.md).

- Sign-in is by email and password, and by Google (#55; the owner confirmed it works in production on 2026-11-30). **One account per email address**, compared case-insensitively; addresses are stored in lower case.
- **Waitlist mode** ([ADR-0045](../architecture/adr/0045-waitlist-mode.md), asked by the owner on 2026-12-12): while `FEATURE_WAITLIST` is on, **no new account can be made**, by email or by Google, and the sign-up page offers the [interest list](#interest-list) instead. The refusal is the same for every address, so it never says whether one has an account. Existing accounts sign in as before. Nothing can be bought either ([plans](#plans-trial-and-pip-credits)).
- **Password:** 8 to 128 characters and no composition rules (they do not make passwords better; passphrases are welcome). The strength meter on the screens is guidance and never blocks submitting. There is **no account lockout** (it would let anyone lock a victim out); abuse is limited per client address by rate limits.
- **A password sign-in needs a verified email**, and Google sign-in counts as verified. This is the default chosen in #54, which **the owner confirmed on 2026-11-14** ([ADR-0012](../architecture/adr/0012-email-delivery-and-verified-sign-in.md)); it is a setting (`REQUIRE_VERIFIED_EMAIL`, `true` by default).
- **Verification link:** valid 24 hours; following it verifies the address and signs the person in. **Reset link:** valid 1 hour, works once, and a successful reset ends every session of the account.
- **Recovery never reveals whether an address has an account.** The answer is the same for both, and so is the wait: at most one email of each kind per address every 30 seconds.
- **Sessions** last 30 days and are renewed daily when used. The cookie is `HttpOnly`, `SameSite=Lax` and belongs to the web origin.
- **Language at sign-up:** the language the person was using (chosen, or detected as in [Locale and currency](#locale-and-currency)) is recorded as their language, which their emails use too. Currency, country, nationality and time zone are not inferred from it.
- **Terms and privacy:** creating the account is the acceptance, stated next to the submit button with links to both (no checkbox to tick). Acceptance is not stored yet. The Terms and Privacy are published for the live product (#213); a fuller text and a legal review are the owner's, later.
- **Email** is transactional only (verification and reset, the two [free-week emails](#plans-trial-and-pip-credits), the [weekly saving reminder](#the-saving-habit) and the [interest list](#interest-list)'s confirmation): plain, in the person's language, with no tracking and no remote images. Marketing email needs explicit consent: the [interest list](#interest-list) collects it with double opt-in, and no campaign is sent today.
- **Every mutation is audited** with the names of the fields it changed, never their values. Another user's data is reported as not found.

## Trips

- A user can have many trips.
- **Status** is set explicitly: `active`, `traveling`, `completed`, `archived`. Archiving hides a trip from the default list; it does not delete it, and setting the status back to `active` restores it. **Deleting** is only for an archived trip, after a confirmation, and takes everything in the trip with it.
- **Title:** trimmed, 1 to 120 characters. **Start date:** a real calendar date or none. **Currency:** an active ISO 4217 code, `USD` by default (the UI pre-fills the user's preferred currency). A trip is **private**: only its owner and the people they invite can read it, and only the owner and editors change it ([Planning together](#planning-together)); anyone else gets "not found".
- **Stage** is derived, never stored (`journeyStage`; no screen shows it yet). Each station is met when its condition holds, and the trip sits at the first unmet station. When everything is met, the trip is at `ready`:
  - `dream`: a destination;
  - `explore`: any place added to a stop;
  - `connect`: a route (2+ stops);
  - `plan`: every day planned;
  - `save`: fully saved;
  - `prepare`: documents, stays and checklist done;
  - `ready`: all of the above.
- **Stops (destinations)** are ordered and have `nights ≥ 0`. Day trips have 0 nights. A stop is `planned` or `draft` (a Pip proposal not yet applied). Drafts never count towards days, milestones or next steps.
- **A stop's spots (the pin card's "Spots", the map's mini-pins):** up to 30 per stop, each with a name (1 to 120 characters), a **kind** (stay, food, sight, shop, transport or other; `sight` when none is given, and for spots saved before kinds existed), an optional place on the map and a done mark. A spot with a place shows on the map as a mini-pin with the mark of its kind, from city zoom on; one without a place is listed and says so. A place comes only from a real point of interest on the map near the stop or from the person marking it on the map: nothing is invented. **The spot route:** once a stop has two spots with a place, the person may draw its route: the placed spots get letters A, B, C… in their list order and are joined by straight lines, each leg and the total shown **as the crow flies (an estimate)**, never as directions. ↑/↓ reorder; "Shortest order" suggests one (start where the person sleeps, then always the nearest spot), which Undo takes back.
- **Days:** consecutive local dates from `trip.start` across planned stops in order, one day per night. Without a start date, days are still numbered but have no dates.
- **The trip's days:** one day per night, in route order from the start date, then the **departure day** (the day after the last night), spent at the last stop slept in. Day trips (0 nights) add no day of their own; a route of day trips only is one day. The departure day can hold places (the card says "you leave today, so plan the morning"), but it is not needed for "Every day has a plan".
- **From the map to the days:** the itinerary (the former Days page, now on the trip's page, [ADR-0035](../architecture/adr/0035-trip-workspace.md)) offers each stop's map spots (not where the person sleeps or arrives) first among its ideas, those not on the plan yet; one tap puts one in "No day" with a typical time (a sight 2 h, food, shopping and other 1 h).
- **A first plan for the days** (2026-12-02, after the usability test): a trip made from the landing's plan or the onboarding starts with its sights on the days, and an itinerary with no places offers the same for the map's spots ("Put my map's places on the days"). Each stop's spots go on the days spent there, the close ones together, at most four a day; what does not fit waits in "No day". The departure day and the last day before it stay free, so "Every day has a plan" is still earned by the person (a one-night trip uses its only day). A trip that already has places on its plan is never touched. It is a plan to change: it knows nothing about opening hours.
- **Places on days (the day plan):** a trip keeps up to 200 places to see, each with a name (1 to 120 characters), an estimated time (15 minutes to 12 hours), an optional stop and a day or "No day". A new place goes to "No day". Places move to a day (at its end or before another place of that day) by drag and drop or the "Move to" select, and every move can be undone. A day's load is the sum of its places' times: **more than 9 hours is a "full day"**, under 3 is "light". A place on a day spent at another stop shows a warning ("Outside the stop"), never a block. When the route changes, nothing is lost: a day the route no longer reaches reads as "No day", and a place whose stop was removed reads with no stop. "Every day has a plan" (readiness) is earned when each day has at least one place.
- **Calendar file:** once the trip has a start date, "Add to calendar" downloads an iCalendar (`.ics`) file made in the browser: one all-day event per day ("Day 1 · Lisbon · Portugal": the day, its stop and the trip's title) with that day's places and times. Event ids are stable, so importing again updates the same days. Nothing is sent anywhere.
- **Ideas to fill the days:** the itinerary suggests up to 6 places worth a visit near each of the first 6 stops, with a kind of visit and a typical time (45 minutes for a viewpoint, 3 hours for a beach, 8 hours for a day trip or a theme park), leaving out places already on the plan. They come from the places provider (Geoapify, with its credit) when it is configured, otherwise from Globetrot's own short list for the 12 most chosen cities (labelled as such, with "check opening times"). One tap puts an idea in "No day" with its typical time; nothing else is assumed (no prices, hours or bookings).
- **Next steps:** up to 4, in this priority order:
  1. place the first pin;
  2. the first stop (with nights) that has no bed: neither a stay cost on it nor a spot of kind `stay` (see `stays` below);
  3. the number of empty days;
  4. the first unchecked document;
  5. the monthly saving needed. This one appears only when not on time, a departure date exists and departure is still ahead.

  The domain returns structured steps for the UI to localize (the `nextSteps` catalog). No screen shows them yet: the trip's page lists the next three stamps to earn instead (stamps never earned, since a stamp is never taken back).
- **Connections** between pins are first-class (`sequence`, `alternate`, `custom`; each point decided by the owner on 2026-11-30, [ADR-0041](../architecture/adr/0041-connections-between-pins.md)). A connection is conceptual, never a geographically accurate route, and joins two different **stops** (spots and day places are not ends). **`sequence`** is the route order: each stop to the next, with the leg's way of travel; it is derived, never stored. **`alternate`** is another possible way between two stops (a plan B) and **`custom`** a free link in the person's own words ("day trip", "same hotel"); each takes an optional label (1 to 60 characters) and an optional way of travel, and neither changes the order, the nights, the days or the distances. The same connection twice is refused (two plans B by different ways are two); at most 100 per trip. The owner and editors draw, change and remove them; viewers see them; the public link does not show them. **A connection goes with its stop:** removing a stop removes its connections in the same save, and Undo brings both back.

## Budget

- Every expense has a status: `estimate` (≈), `confirmed` (✓), `paid` (●), `unknown` (?). It is always shown as a glyph plus a word.
- An expense belongs to the whole trip or to **one stop** (a stay in Lisbon, say). On the Budget screen, "Add expense" offers an optional **Stop** select for every category, with nothing chosen (the whole trip) by default; replacing a cost without saying its stop keeps it. A stop must be one of the trip's stops. When a stop leaves the route, its costs become costs of the whole trip; reordering the route or changing its nights keeps them on their stop. A day or an activity as a cost's place comes later. _Decided by the agent on 2026-12-01 (#263); waiting for the owner's review._
- Categories (domain keys): `flights`, `stay`, `local_transport`, `intercity_transport`, `food`, `experiences`, `insurance`, `documents`, `taxes`, `shopping`, `buffer`, `other`. Custom categories come later.
- Totals are computed by category, by status, by stop and for the whole trip, always in the trip currency. Expenses must be converted before totals are derived.
- Estimates are labelled as typical ranges, never quotes: the Budget screen says "≈ Estimates are typical ranges."

## Savings plan

- `left = max(0, total − saved)` (trip currency). Status: `no-costs` (total = 0), `fully-saved` (left = 0) or `saving`.
- If `monthly > 0`: `months = ceil(left / monthly)`. The **ready month** is today's month + `months` ("by April 2027").
- `monthsUntilDeparture` = whole calendar months from today to departure. A month counts once its day-of-month is reached, so 7 Nov 2026 → 3 Apr 2027 is 4.
- `need` = `ceil(left ÷ monthsUntilDeparture)`, rounded **up** to three significant digits and to at least one major unit (R$ 1,825 → R$ 1,830; ¥182,543 → ¥183,000). When departure is less than a month away, `need = left`.
- `onTime` = `months ≤ monthsUntilDeparture`. It is unknown (`null`) without a departure date and false when monthly = 0. Saving `need` per month is always on time.
- Progress is saved ÷ total in basis points, capped at 100%.
- Edge cases that need explicit copy: no costs yet; already fully saved; monthly = 0; no departure date; departure in the past or today (`departed`).
- Deliberate differences from the prototype: it used "the 5th of the month" for the ready date and fixed rounding to 10 BRL. Both are replaced by the month-based and currency-neutral rules above.
- **Trip ceiling** (optional, design handoff v2): the most the person wants the trip to cost, in the trip's currency. `ceilingSlack = ceiling − total`: positive is slack ("$1,078 of slack under your ceiling"), negative is over it ("$200 over your ceiling"). Without a ceiling nothing is compared. The ceiling never changes the savings answer.
- **Live answer.** While the monthly amount moves, the Budget screen recomputes the answer with this same rule (`savingsPlan`) and saves the new amount; the sentence never comes from a guess in the screen.
- Savings tracking is a record only. Globetrot never holds funds, and the screen says so next to the savings inputs.
- **Money charts** (ADR-0036): the trip's overview and the Budget screen show the headline figures (total, saved and its share, left with the ready month, the monthly amount or the one that arrives in time), a savings chart and, on Budget, the costs per category and per status. The savings line is real: it starts at the savings typed in and adds each week's check-ins (`GET /v1/trips/{id}/savings/history`, everyone's on a trip planned together) up to today. From today the dashed **plan** line adds the monthly amount month by month until the trip total or the departure, never more than two years; when it cannot reach the total in time the chart says so. The goal is the trip total. Statuses keep their glyph and word (● paid, ✓ confirmed, ≈ estimate, ? unknown), and every chart has its numbers in a table for screen readers. No chart invents money: without costs the panel asks for them instead.

## Readiness milestones (trip "visa page" stamps)

Nine per trip, each recorded once with a date when it first becomes true:

1. `dest`: at least 1 planned stop.
2. `route`: at least 2 planned stops.
3. `budget`: at least 1 expense.
4. `saved`: saved at least 10% of the total, and total > 0. This replaces the prototype's fixed "R$ 1,000" and is currency-neutral.
5. `docs`: there is at least one document item, and all are done.
6. `stays`: at least one planned stop has nights > 0, and every such stop has **a bed**: a `stay`-category expense on that stop, **or** a spot of kind `stay` on that stop (where the person sleeps). Day trips never need a bed. A stay cost for the whole trip is no bed for any stop. While the stamp is missing, the screens name the first stop without a bed ("Add where you sleep in Lisbon"). _Amended by the agent on 2026-12-01 (#263); waiting for the owner's review. Before, only a stay expense counted, and since costs had no stop no trip could earn `stays` (nor `ready`)._
7. `itin`: the trip has at least one day, and every day has at least 1 scheduled place.
8. `check`: the checklist is not empty, and every item is done.
9. `ready`: all of the above, and `left = 0`.

Stamps are recorded once, with the date they were first earned, and are **never taken back** if a condition later becomes false. This holds since 2026-11-30 (the owner confirmed the rule that day):

- **Every change that can earn a stamp records it**, in the same transaction, whichever screen made it: the route, a cost, the savings or a weekly check-in, moving a place onto a day, the lists, applying or undoing a Pip proposal, and a trip made with stops (from a suggested plan, an example or a copied route). The conditions above only decide when a stamp is newly earned.
- **Every screen that shows a trip's stamps** (the visa page on Lists and its passport tab, the trip's page) shows a recorded stamp as earned for good, with its date, even after an item is unticked or removed, or a cost or a stop is removed. The trip's page offers as next steps only stamps never earned.
- **Undoing a Pip proposal** puts the plan back, not the stamps: one that applying earned stays.
- **A change also records what the trip met just before it**, with the change's day. So a trip that met a condition before stamps were recorded this way keeps that stamp even when its first change breaks the condition; such a stamp is not celebrated, since the change did not earn it. Until that first change it shows as earned while the condition holds, without a date.

Newly earned stamps, in display order, drive the celebration queue. A stamp is celebrated **only the first time** the trip earns it: unticking and ticking an item again shows no second celebration. **The celebration follows the stamp, not the screen** (2026-12-01): a change on the lists, the budget (a cost, its removal or its undo, the savings), the itinerary (moving a place onto a day), the map (the route, a stop's spots) or in Pip (applying or undoing a proposal) answers the stamps it earned for the first time (`stampsEarned`, `firstTime` on the lists), and the same celebration shows over the screen: the stamp drops in (it simply appears with reduced motion), one stamp after another when a change earned several, with Continue, Share my trip and See passport. The weekly check-in on Today celebrates the stamps it earns too ("First 10% saved", "Trip ready"; a check-in on a trip planned together goes to the person's own savings and earns none). A trip made with stops celebrates its first stamps ("Destination chosen", "First route drawn", "Budget estimated") on its first page: the map, after an example or a suggested plan from Discover, handed over by a short-lived cookie, never the address, so a link cannot show a celebration; a copied route on the community post, at once. Repeating the same request (the same key) celebrates nothing again. Not celebrated: the first trip made in onboarding (it ends on its own answer screen, and its stamps show on the visa page), the trip made from the plan built on the landing (the owner's decision of 2026-12-02: the person sees the trip's total and month first, and the stamps show on the visa page) and bookings forwarded by email, which earn no stamp themselves: they become a Pip proposal, and applying it celebrates what it earns.

Financial readiness never implies travel readiness. Documents, reservations and entry rules are separate items.

Implementation: `packages/domain/src/trip/` (`tripDays`, `emptyDays`, `tripTotals`, `savingsPlan`, `milestones`, `stopsWithoutBed`, `recordStamps`, `earnedStamps`, `journeyStage`, `nextSteps`). It is tested against the prototype's Japan demo board in `__fixtures__/japan-demo.ts`. The application records and reads stamps in `packages/application/src/checklists/stamps.ts` (`recordNewStamps`, `readinessOf`).

## Passport

- The passport belongs to the **account**. It is decorative and fictional, and must never look like or claim to be an official document.
- Each trip gets a **visa page**. Readiness stamps land there.
- **Place stamps** (country, city) are added when a trip is completed or when a user declares a past visit. They are labelled `self-declared` unless a real verification mechanism exists. Not built yet: today the passport holds the Globetrot visas below.
- **Globetrot visas** (design handoff v2): marking a stop **visited** on the board is a self-declared visit. The first visited stop in a country stamps that country's commemorative visa, one per person and country, with the stop's name and the date. A visa is a souvenir: it is **never taken back**, even if the stop is un-visited, the stop is removed or the trip is archived. Wherever visas are shown, the UI says they are commemorative and not official documents.

## Profile and My Pip

- **The profile** (`/app/profile`) is the person's own page: their name, home city, Pip, a few numbers (countries and continents with a visa, trips) and their visas grouped by year, newest first, with a continent filter. Continents follow the UN M49 grouping (`continentOf` in `@globetrot/domain`): Africa, the Americas split into North and South (Central America and the Caribbean count as North), Asia, Europe, Oceania; Antarctica has its own entry. Following, sharing and visa privacy arrive with the community.
- **My Pip.** Pip is drawn as the globe itself (dotted continents and a grid on its body). Each person may name their Pip (1 to 16 characters; empty brings back "Pip"); nothing changes until **Save**. **The wardrobe (hat, outfit, bag, bag colour) is switched off for now** (November 2026, the owner's call: it did not sit right on the body in every pose): it is not offered and not drawn, but a stored look is kept for when it returns. Cosmetic only: nothing is paid or locked.

## Photos

Decision record: [ADR-0014](../architecture/adr/0014-photos-and-storage.md).

- Photos can be added to **moments and tips** (up to 4) and to **a stop's pin card** (up to 12). JPEG, PNG or WebP, up to 8 MB; the web app resizes them to at most 2048 px first. At most 100 uploads a day.
- **Location and camera data are always removed** before a photo is stored, and the screens say so.
- Every photo has a description for people who cannot see it (optional; a post photo without one reads "Photo by {name}").
- A photo is private to its owner until it is placed on a post; then whoever may see the post may see the photo. Stop photos stay private with the trip, and a shared route never carries them.
- Only one's own uploads can be placed.

## Community

Decision record: [ADR-0013](../architecture/adr/0013-community.md).

- **Hidden until it has enough people:** the community screens and Discover's community section show only when `FEATURE_COMMUNITY` is `true` (off by default); otherwise `/app/community` is not found. Posts, follows and profiles are kept, so turning it on loses nothing.

- **Posts** are a moment, a tip, a route, a visa or a goal. Moments and tips need words (up to 500 characters) or photos; the others may add words. A place can be tagged by name (the current trip's stops are suggested). See "Photos" above.
- **Shared data is a snapshot, made from the author's own data when they post.** A route shows the stops and nights as they were, never a link to the private trip, and its planned total only if the author unticks "Hide budget amounts" (labelled an estimate). A goal shows the trip and the month the savings plan says it is ready, **never amounts**. A visa shows the country, the city and which country it was in the passport, and says it is commemorative.
- **Who sees a post:** its author always; everyone else when it is public (or they follow the author for "Followers only"), it is not deleted, they did not mute the author or report it, and reports did not hide it. Anything else answers "not found".
- **People appear only when they act.** The first post, comment, like or follow gives the person a handle made from their name (with a number when taken; they can change it). Until then nobody sees them. "Who to follow" lists only people with public posts in the last 30 days; "Trending destinations" counts countries tagged on public posts in that time.
- **Following is open**, muting and saving are private. Comments can be removed by their author or by the post's author; deleting a post or a comment can be undone.
- **Reports:** once per person and post; the post disappears for the reporter at once and for everyone but its author after **3** distinct reports, until it is reviewed. Limits: **30 posts and 200 comments a day**.
- **Copying a route** makes a new private trip in the person's preferred currency with the stops and nights, which is the person's own from then on. **One copy per person:** once they have it (not archived), the post offers "Open on my map" instead, and copying again hands back the same trip. "+ Save to my trip" puts a tip's or moment's place into the current trip's "No day".
- Never share someone else's live location; there is no live location in Globetrot.

## AI (Pip)

- **Pip is always there; using it is the choice** (owner, 2026-11-30): while `FEATURE_PIP` is on (it is in production), every person sees Pip's button and "Ask Pip" links. A person uses Pip by opening its chat, or never does; there is no setting to turn Pip on or off. (The stored `pipOptIn` preference from onboarding is not read and is not a switch.)
- Output is a structured **change list**, never free prose that edits data.
- Proposals are previewed (pencilled pins, dotted routes) and can be partially applied. Applying them creates an undoable record.
- Pip never invents confirmed bookings, prices, availability or entry/visa rules. Entry rules always link to official sources.
- **An answer can be reported** in the phone app (what is wrong with it, and an optional note), once per answer; the report is kept with the account's data, goes out in its export and is deleted with it.
- Usage is metered per user: one credit per answered request, from the plan's monthly credits first, then bought ones, and at most **40 requests a day** on any plan (see [Plans, trial and Pip credits](#plans-trial-and-pip-credits)).
- **Pip v1** ([ADR-0016](../architecture/adr/0016-pip-on-deepseek.md)): the person asks in their own words; Pip (DeepSeek) answers up to 24 changes of these kinds: add, remove or reorder stops, change nights, add a place (to "No day", or to a day of the trip spent at that place's stop: asked for an itinerary, Pip plans day by day, filling the empty days first; applying keeps a day only when the route, as it is then, spends that day at the place's stop, otherwise the place lands in "No day"), add a checklist item, add a cost (always `≈ estimate`, in the trip's currency) and set the monthly savings amount. Every change is ticked by default and can be unticked; **Apply** runs the ticked ones together, **Discard** changes nothing, **Undo** (24 hours) puts the trip back as it was before applying. While a proposal waits, its new stops are pencilled on the map (dashed, not real stops) and the route panel says so; “Ask Pip” on each trip tool only writes an idea into the box, nothing is sent until the person asks.
- **Pip fills a pin** (the pin card's "Pip, suggest places in …"): the card sends the real places the person's map shows near that stop (at most 40; any farther than 40 km from the stop is ignored) and Pip may only pick among them, by reference: the server fills in each spot's name, place and kind (read from the map's own category), so a spot Pip suggests always exists on the map and nothing is invented. That request answers spots for that stop and nothing else. They are offered in the card and drawn dashed on the map; each is ticked by default, **Add** keeps the ticked ones as the stop's spots, **Discard** changes nothing, **Undo** takes them back. It costs one credit like any request, and the card says so.
- **The estimate is Globetrot's calculation, not Pip's** (the owner's question of 2026-12-02): the same engine answers everywhere, from researched prices with a source and a date. Pip sees the trip's estimate part by part, answers with its numbers, and adds a cost only for a price the person wrote (or in a booking they sent). Pip has no internet access, so a price from it would be a guess. This is an instruction to the model; the person still reviews every change before it applies. A trip with no estimate lines works as before.
- **What leaves Globetrot:** only the trip's plan (title, dates, stops, nights, places, checklist labels, cost totals, the estimate's parts, savings amounts) and, when a pin is being filled, the names and categories of the map places offered, never the person's name, email, home city or other trips. The Pip screen says so.

## Sharing a trip

- The owner can turn on **one public link per trip** (from the trip's page). The address is 128 random bits; anyone who has it can open the page, and search engines are told not to list it.
- The page shows the trip's title, the route (stops in order, their countries and nights, drawn as a sketch), the **month** of departure (never the day, so nobody learns when a house is empty), and the savings answer as a percentage and a ready month.
- **Amounts** (cost, saved, monthly) show only if the owner ticks "Show the amounts". **The places planned on each day** (numbered days, never dates) show only if the owner ticks "Show the places for each day"; both are off at first. The person's name, email, notes, photos, checklist and places without a day never show.
- **Stopping** deletes the link: the old address answers "not found" for good, and a new link gets a new address. Stopping always works, even when the account holds more trips than its plan keeps; turning sharing on is a change like any other, so it waits in that case ([Plans](#plans-trial-and-pip-credits), [ADR-0023](../architecture/adr/0023-free-plan-trip-pass-and-prices-in-reais.md)).
- When a change earns a stamp, the celebration offers **Share my trip**: it turns the link on if needed and opens the phone's share sheet (or copies the link).
- **Language:** the social card and link preview speak the owner's language, like the title they wrote. A link shared from a non-default language names it (`?lang=pt-BR`), so friends open the page in that language; the page otherwise follows the visitor's own choice.
- An archived trip's link answers "not found" too. The page invites visitors to plan their own trip (the free week).
- **The page has the trip's trailer** ([below](#the-trips-trailer)), and a link can lead straight to it (`?watch=1`).
- **Copy this itinerary** (2026-12-15): the page's first call copies the trip into the visitor's account (after sign-in or sign-up). The copy is a new private trip of theirs, in their currency, with no start date: the route with its nights and, only when the link shows places, its spots (none done) and the places planned on each day: a copy never carries places the page does not show. Never the costs, the checklist, notes, to-dos, photos or the dates. It counts as a new active trip for the plan, like any other. A switched-off or archived link copies nothing ("not found"). This is how a trip someone planned for another person reaches them.

## The trip's trailer

"Watch the trip" plays the plan as a short film over the whole screen, on the trip's page and on its public link (since 2026-12-22). It needs no AI and nothing extra from the person: a trip with one stop already has one.

- **What it shows:** the trip's name, dates and days left; then each stop in order, reached along the route, with its country, nights, dates and up to four places planned there (the rest are counted); at the end the savings answer, when there is one, and the nights, places, countries and distance. The distance is the straight lines between stops, and says so with "≈".
- **Who sees what:** members see the exact dates and the places planned or marked on the map. A public link plays only what its page shows: the month, numbered days, and places only when the owner shares them. It never plays the savings answer.
- **Photos** are of the places, never the person's own: one per stop for the first six stops, with the author and licence on screen ([ADR-0038](../architecture/adr/0038-destination-photos-pexels-and-wikipedia.md)). They are asked for only when someone opens the trailer from a public link. A stop without one is shown on the map.
- **How the person travels:** the way chosen for the leg; with none, a hop under 250 km goes by road and the rest by plane. It is a drawing, not a suggestion.
- **At the end** the owner can share a link that opens the trailer, which turns the public link on if needed (as "Share my trip" does). A visitor can copy the itinerary.
- **Save the video** (since 2026-12-23): the last scene makes the trailer a vertical MP4 (1080 × 1920, no sound) to share or download, on the person's own device: nothing is uploaded or stored. It is made for posting, so it tells less than the film, **whoever makes it**: the month instead of the dates, and never the savings answer. The places are the ones in the film. Each photo keeps its author and licence on screen, and the last scene ends with where to plan a trip like it. A long trip plays up to 1.5 times faster to fit a minute. A browser that cannot make it says so and names the ones that can.
- **Always in the person's hands:** pause, back, next and close by touch, pointer and keyboard (Space, the arrows, Escape). With reduced motion nothing flies: it is a slideshow of the stops. Everything it says is also on the page in words.

## Planning together

Decided in [ADR-0024](../architecture/adr/0024-trip-members.md).

- A trip has one **owner** and any number of **members**: an **editor** changes the plan (route, days, money, checklist, Pip proposals, title and dates); a **viewer** only reads it.
- Only the owner archives, restores, deletes, shares the public link, buys a trip pass, invites, stops links and removes people. A member can leave.
- **Invites are links the owner copies and sends**; Globetrot sends no email to other people. A link works for 7 days, for as many people as the plan allows, and can be stopped. Opening it asks to sign in or sign up first.
- **How many people can join:** 1 on the free plan; anyone during the free week, on a paid plan, or on a trip with a pass.
- Someone who is not on a trip gets "not found" for it, exactly like a trip that does not exist.
- Trips shared with a person appear in their list and switcher as "Shared" and do not count towards their own active-trip limit.
- Screens of a shared trip refresh every 30 seconds while open, and every trip refreshes when the person comes back to the tab. There is no live sync yet: the last save of the route wins.
- **Money between the people** ([ADR-0025](../architecture/adr/0025-money-between-members.md)): the trip's total is split equally, or in custom parts the owner sets (adding up to the whole trip). Each person keeps their own "already set aside" and "each month" for their part and sees when they will have it. A cost can say who paid it (someone on the trip). **Settling up** counts only paid costs (never the rough guess) and says who pays whom, in as few payments as it finds; paid costs with nobody named stay out and the screen says how much. Paying each other happens outside Globetrot.

## Public itineraries and the progress card

Decided in [ADR-0028](../architecture/adr/0028-public-itineraries-and-story-card.md).

- Each suggested destination has a public itinerary page in Portuguese (`/roteiros/...`) and English (`/itineraries/...`): the reference route, the experiences (the little-known ones marked), the typical cost per person on a budget and in comfort with the research date, and what to set aside each month for 6 or 12 months. "Make this trip mine" opens the planner with that destination.
- Prices start in reais at the Portuguese address and in US dollars at the English one, until the visitor picks another currency on the page; the conversion says its source.
- The trip's page offers a progress image for stories from the trip's public link: amounts only when the link shows amounts, otherwise the percentage saved.

### Where can I go

- `/pra-onde-da` (Portuguese) and `/where-can-i-go` (English) answer, without an account, which places someone can afford and from which month: where they leave from, what they save a month, what they have saved, the length and the month they would like to go by. It is for **one person, on a budget** (a hostel and public transport), with the way there.
- **One total everywhere:** a suggested destination costs what the planner shows for the same city and days; any other country uses its cost level and the distance to its main city, and the page says that is less precise. Every amount is an estimate with its research date.
- **The answer has four groups:** by the month asked, up to 6 months later, up to a year later, and later. The headline counts countries, never the person's own. The map is never the only way: a field and lists give the same answers in words.
- **Never suggested:** countries the US advisories put at "do not travel" or "reconsider travel", except Colombia, whose warning is about some regions ([list and sources](research/suggested-plans.md#countries-never-suggested)). They show no estimate on this page; someone who picks one for their own trip still gets it. Passport, visa, vaccines and insurance are not in the amounts, and the page sends people to an official source for entry rules.
- The answers live in the page's address, so a link or image passed on shows the numbers typed; the page says so. They never reach analytics ([what leaves in an address](../engineering/analytics.md#what-leaves-in-an-address)).

## Bookings by email

Decided in [ADR-0032](../architecture/adr/0032-bookings-by-email.md).

- Each person has a private address on the Pip page. A booking confirmation forwarded there becomes a Pip proposal for their most recent active trip, reviewed and applied like any other. Only the start of the email is read; costs come in as estimates; it uses a Pip credit. Pip never books anything.

## Partner links

Decided in [ADR-0031](../architecture/adr/0031-partner-links-and-metrics.md).

- A stop's card can offer "Tours in {place}" and "Stays in {place}", and Today's insurance and eSIM suggestions a partner page, only when the owner configured the partner. Each is labelled as a partner link that may earn a commission, never shows a price and opens the partner's own page.

## Miles

Decided in [ADR-0030](../architecture/adr/0030-miles-in-the-savings.md).

- A person can keep their balances in Smiles, LATAM Pass, Azul Fidelidade, Livelo and Esfera, and choose how many miles of each go towards a trip (never more than the balance).
- Each balance shows a typical value in reais (a researched range per thousand miles, with its date and sources). It is always an estimate: what miles buy depends on the route, the date and the programme.
- On the Money screen the answer counts the middle of that value, in the trip's currency at the reference rates: what is left and when it is ready (the person's own part on a shared trip).

## Referrals

Decided in [ADR-0029](../architecture/adr/0029-referrals.md).

- Each person has a link with their code (on the plan page). A visit through it keeps the code for 30 days.
- A new account counts for whoever sent it once, within 7 days of signing up, never for itself.
- When that friend first pays (a plan or a trip pass), the referrer gets one free trip pass, once per friend. It is used on any of their own trips from the trip's page and lasts like a bought pass.

## Interest list

Decided in [ADR-0037](../architecture/adr/0037-interest-list.md). For visitors who are not ready to sign up.

- **Joining** needs an email, the language and a ticked consent box (unchecked by default). Only the address, the language, the form it came from (`landing` or `itinerary`), the first visit's origin (campaign tags, the referring site's domain, the page path), the consent time and the consent text version are kept. **No IP address.**
- **What the list promises** (approved by the owner on 2026-11-27): "news about Globetrot and trip-planning tips, at most 2 emails a month, unsubscribe in one click" (pt-BR: "novidades do Globetrot e dicas de planejamento de viagem, no máximo 2 e-mails por mês, cancele em um clique"). The form and the confirmation email say it, and the stored consent version (`2026-11-27`) is this wording. Changing the wording means a new consent version.
- **Double opt-in:** a confirmation email in the person's language; only confirmed addresses are on the list. The link works for 48 hours. **Unconfirmed entries are deleted after 7 days.**
- **Confirmed entries are kept** until the person unsubscribes or deletes their account.
- **Unsubscribing** takes one click, without signing in, from any list email (a link and the mail client's own unsubscribe button). It deletes the entry and keeps only an irreversible keyed hash of the address, so **the list never emails that address again**, also when someone types it into the form later. Rejoining needs a future path where the person proves they own the address (for example from a verified account).
- **The answer never says** whether an address was already on the list.
- **Anti-flooding:** at most 3 confirmation emails per address in 24 hours, and a daily ceiling for all of them; over it, nothing is sent and the answer is the same.
- **Internal entries** (the team's and test addresses, or a device marked with `?interno=1`) work like any other and never count.
- **With an account:** when the account's verified email is on the list, the account export includes the entry and deleting the account deletes it.
- **No campaign is sent today.** Sending anything to the list needs the owner's yes.

## The plan until departure

Decided in [ADR-0044](../architecture/adr/0044-the-plan-until-departure.md).

- The trip's page lists what to buy and do until departure, each with a suggested date counted back from the first day; a date already past reads "now". Without a first day it asks for one, and it is gone once the trip begins.
- The dates are Globetrot's suggestions, never a rule, a price or someone else's deadline, and the page says so.
- Steps for leaving the country are shown only when a stop is outside the person's home country (without one: Brazil for a trip in reais, the United States for one in US dollars). Today's suggestions follow the same rule.
- People who can edit the trip mark steps as done, for everyone on it.
- The whole plan comes with a paid plan, the free week or the trip's pass. The free plan sees what is done and the next step with its date, and how many steps wait.
- On a trip with a pass, its owner gets an email when the suggested date of a step not done arrives: every step due together, each step once. On by default; Settings turns it off.
- **The pass is offered once the answer is yes:** one line under "you can go" on the Budget, and one under the plan until departure, to the trip's owner without a paid plan and without a pass on it, in the free week too (the emails are what the pass adds then). Only before a known first day, because the emails follow that date. Never before the answer and never over it.

## Offline reading

Decided in [ADR-0027](../architecture/adr/0027-offline-reading.md).

- On a paid plan, in the free week or on a trip with a pass, the trip's screens (Today, the trip's page with its itinerary, the map, the budget and the checklist) keep their last version on the device and open without a connection, with a line saying it is the last saved version.
- **It has to be opened once online on that device,** which saves all five screens with their styles and scripts. After that the home-screen icon (`/app`) and the site's address open the trip without a connection. On an iPhone the home-screen app keeps its own copy, so it is opened from the icon once.
- **The trip's page says whether the trip is saved on this device** and, opened, how to put the icon on the home screen of that phone (a button where the browser offers it). The copy is saved again when the current trip changes and when the person leaves the page, at most once a minute.
- Changes need a connection; nothing typed offline is saved later. Map tiles are not saved.
- Signing out deletes the saved screens.

## The saving habit

Decided in [ADR-0026](../architecture/adr/0026-saving-habit-and-countdown.md).

- **Weekly check-in:** "I set this aside this week" adds the amount to the person's savings for the trip (their own part on a shared trip, the trip's savings otherwise). One per person, trip and week; checking in again that week changes the amount. Weeks follow the person's time zone.
- **Streak:** weeks in a row with a check-in, up to this week (or last week while this week's is still to come).
- **Suggested amount:** a week of the person's monthly amount.
- **Countdown phases** from the start date: more than three months, one to three months, under a month, the last week, travelling, back. Each phase suggests checklist items the person can add. They are reminders, not entry rules or deadlines.
- **Today** (`/app/today`) shows the countdown, the check-in and the phase's suggestions. **While travelling** (2026-12-15), when the person's own date (read on their device) falls on a day of a dated trip, Today opens with that day: "Day N of M", the stop (arriving, in, or leaving), the places planned for it in order, each with a "Directions" link that opens a map search for the place in its city in a new tab (Google Maps: a link the person follows, nothing is sent from Globetrot), "Ask Pip about today" when Pip is on, and a line for tomorrow. Outside the trip's dates it shows nothing.
- **Weekly reminder email:** on Sundays (the person's time), only when they save monthly for an active trip and the week has no check-in, at most once a week, to a verified address. On by default; off in Settings.

## Plans, trial and Pip credits

Decided in [ADR-0019](../architecture/adr/0019-plans-trial-and-pip-credits.md), changed by [ADR-0023](../architecture/adr/0023-free-plan-trip-pass-and-prices-in-reais.md) and [ADR-0033](../architecture/adr/0033-pricing-adjustments-before-launch.md). While **waitlist mode** is on ([ADR-0045](../architecture/adr/0045-waitlist-mode.md)), nothing can be bought: the prices are shown, every plan and pass button leads to the waitlist, and inside the app a note replaces the buy buttons. Prices come from `PLAN_PRICES`, `TRIP_PASS`, `TOP_UP_PRICES` and `TOP_UP_SMALL` in the domain, never from components.

| | Free | Explorer | Voyager | Trip pass |
|---|---|---|---|---|
| Price (USD) | free for good | US$4.99 a month or US$39.99 a year | US$9.99 a month or US$79.99 a year | US$9.99 once |
| Price (BRL) | free for good | R$14,90 a month or R$119 a year | R$29,90 a month or R$239 a year | R$49 once |
| Pip credits | 15 in the first 7 days, then 5 a month | 100 a month | 400 a month | 50 added to the account, never expire |
| Active trips | 10 in the first 7 days, then 1 | 10 | Unlimited | does not count |
| People to plan with | 1 (unlimited in the first 7 days) | unlimited | unlimited | unlimited on that trip |

- **Price currency:** the language's (above): reais in Brazilian Portuguese, US dollars in English, on the landing, the plan page, the trip pass, checkout and the emails, whatever the person's preferred currency is. There is no currency switch where something is bought (the owner's decision of 2026-12-02).
- **The trip pass is the first offer** (2026-12-02, left to the team by the owner): the landing shows it before the plans and recommends it for one trip, and the plan page shows it before the plans to someone without one. **Voyager is not offered to new buyers:** it appears only to someone who already pays for a plan, or who opens its link. It keeps working for whoever has it, and the phone apps still offer it, one tap away: their offer opens on Explorer, with the trip pass under it.
- **The year comes first** (the owner's decision of 2026-12-02): the landing and the plan page open on the yearly price, shown per month with the whole payment under it and the monthly plan's price crossed out on the landing; the saving is worked out from the prices. Someone already paying by the month sees the month.
- **A price's button leads to its own purchase:** after signing up, the plan page opens on the plan and period picked (`/app/plan?plan=…&interval=…`), and the trip pass on the current trip's page (`/app/pass`), or on the first trip's start for someone with none. Nothing is charged before the person confirms at checkout.
- **The first 7 days** (the free week) have everything open: 15 credits and up to 10 active trips. After them the account stays on the **free plan for good**.
- **One credit is one answered Pip request.** Monthly credits reset each month (from the plan's start, or from the end of the free week on the free plan) and do not roll over.
- **Top-ups:** 200 credits for US$2.99 or R$14,90, or 50 credits for US$0.99 or R$4,90. They never expire and are spent after the monthly ones.
- **Coupons:** the trip pass and the top-ups accept Stripe promotion codes, like the plans (the launch and founder offers).
- **Daily cap:** 40 Pip requests a day on any plan.
- **Active trips** are trips that are not archived. Archiving frees a place; restoring a trip takes one. **Trips with a valid pass do not count.**
- **A trip pass** opens everything paid on one trip (the plan until departure, any number of people, offline reading), for one payment, and adds 50 Pip credits to the buyer's account (bought credits: they never expire). It lasts until 30 days after the trip's last day, or 12 months from the purchase when the trip has no dates, and never less than 30 days. Only the trip's owner can buy it, from the trip's page.
- **More counted trips than the plan keeps** (after the free week, or when a plan lapses): creating or changing anything else waits, with the way out shown (archive trips, add a pass, or choose a plan).
  - Everything can still be seen and exported, and trips archived or deleted.
  - Settings, the community handle, deleting own posts and comments, reporting, muting and paying stay open, and so do stopping a public link, joining or leaving someone else's trip, removing people and stopping invites on one's own trips, one's own savings on a trip shared with them, the weekly check-in, referrals and free passes, and miles (`OPEN_WHEN_READ_ONLY`).
  - In the web app a refused change opens the plan page, which says the change was not saved and why; "Create trip" leads there directly.
  - Data is never deleted for lack of a plan.
- **Canceling** keeps the plan until the end of the paid period.
- **A failed renewal** keeps it 3 more days, then the account is on the free plan.
- The app shows the days left in the free week on every signed-in page, and the plan, credits, counted trips and passes on **Plan & credits** (`/app/plan`).
- **Emails about the free week:** two days before it ends, and once after it ended ("one trip stays free"), in the person's language and its currency, only to a verified address without a paid plan. Each is sent at most once.
- Payment is by Stripe's hosted checkout (card; Pix for one-time payments in reais once switched on in the dashboard). Until payments are switched on, choosing a plan or a pass says so and charges nothing.
- **In the phone apps the stores charge** (Google Play, App Store, through RevenueCat; [ADR-0042](../architecture/adr/0042-store-billing-through-revenuecat.md)):
  - the app shows the store's own price, which the owner sets in each store to mirror the table above (the one exception to "prices only from `PLAN_TERMS`");
  - Explorer and Voyager start with the **store's 7-day free trial**, once per store account (the store decides who is eligible). It runs alongside the account's free week; whoever skips it keeps the free week, then the free plan;
  - the offer after the onboarding highlights Explorer with the yearly plan chosen, Voyager one tap away, and says the price after the trial, that it renews and how to cancel; "Restore purchases" brings back what a store account bought;
  - credit packs are the same; a **trip pass bought in a store is a pass credit** (used on any trip from its page) with its 50 Pip credits;
  - **one plan per account**: a store purchase never replaces a Stripe plan that still runs. A plan bought in a store is changed or cancelled in that store (the web says so instead of offering Stripe's portal);
  - deleting the account does not stop a store subscription: the app says to cancel it in the store too.
- **Push notifications** (phone app, [ADR-0040](../architecture/adr/0040-push-notifications.md)): the weekly saving nudge (with the weekly email, same setting), "your free week ends soon", the trip countdown (30, 7 and 1 day before) and "someone joined your trip". Only with the phone's permission; trip notifications have their own switch.
- **Refunds and disputes on one-off payments** (the owner's rule of 2026-11-27, #195). Refunds are issued by the owner in Stripe, never from the app.
  - A **full refund** revokes the pass and the unspent credits of that purchase: the pass stops counting at once, and the credits it added are taken off the bought balance, never below zero (credits already spent stay spent).
  - A **dispute** changes no entitlement. It is recorded (kind and payment id, never personal data) and the owner is told.
  - A **partial refund** changes no entitlement and is recorded the same way, until the owner decides otherwise (open question).
  - Plans are not refunded by the app: they follow the subscription's state in Stripe.
  - Purchases made in a store are refunded by the store, and a refunded credit pack or pass is taken back the same way, used on a trip or not ([ADR-0042](../architecture/adr/0042-store-billing-through-revenuecat.md)).

## Privacy (applies from day one)

- Trips are private by default, and the API answers "not found" (never "forbidden") for another user's trip.
- The audit log records who changed what and when, with field names only, and cannot be edited. It is kept when an account is deleted: it holds no personal values and its actor id then belongs to nobody ([ADR-0015](../architecture/adr/0015-account-export-and-deletion.md)).
- Future public content must support delayed location publication, and never shows live location.
- Location and camera data (EXIF, GPS, XMP) are always stripped from uploaded photos; there is no option to keep them ([ADR-0014](../architecture/adr/0014-photos-and-storage.md), [Photos](#photos)).
- **Export:** Settings → "Your data" downloads everything the account holds as JSON (never passwords or tokens).
- **Account deletion:** after typing their email again, the person's account and everything in it go for good: trips, visas, community profile, posts and comments (also on others' posts), likes, follows, photos (with their stored files), settings and sessions. It cannot be undone. A paid plan that still renews is canceled at once, before anything is deleted, so nothing more is charged; the unused period is not refunded. If the cancellation fails, nothing is deleted and the person is told to try again. The screen says this before they confirm.
- **Where a sign-up came from** (#202): the sign-up may carry the first visit's origin, the same fields as the interest list's: campaign tags (`utm_source`, `utm_medium`, `utm_campaign`), the referring site's host name and the first page's path, each short and trimmed. It is stored once on the account and never changed. **No IP address and no full URL** (no query string, no referrer path). It is in the account export and goes with the account when it is deleted. The internal dashboard shows it only as counts per source, never per person ([ADR-0031](../architecture/adr/0031-partner-links-and-metrics.md)).
- **The internal dashboard** counts people, never shows them: no email, name or trip content. The team's and test accounts and entries (`ADMIN_EMAILS`, `METRICS_EXCLUDED_EMAILS`, reserved test domains, entries marked internal) never count, and that rule runs inside the database queries, so no address leaves the database for it.

- **Measurement:** cookieless counts (Plausible) when configured; the Meta Pixel only after the visitor accepts marketing cookies, with Accept and Reject equally easy and the choice changeable; conversion events never carry personal data ([ADR-0018](../architecture/adr/0018-launch-measurement-and-consent.md)). *Amended 2026-11-28 (owner decision, #190):* PostHog, when configured, counts anonymous visitors without any cookie or browser storage before the visitor answers the banner and after Reject, and remembers the browser with a cookie only after Accept; every event carries only the page's language; the team's own browsers (`?interno=1`, admin accounts) send nothing ([ADR-0021](../architecture/adr/0021-error-monitoring-and-product-analytics.md), [`analytics.md`](../engineering/analytics.md)).

## Progression (planned, M12+)

- XP comes from an immutable event ledger, with diminishing returns and daily caps.
- Community value (helpful votes from distinct, established accounts) outweighs volume.
- Planning achievements count once per trip and require a minimum of real content.
- Meaningful progression must be available without frequent international travel.
- Rewards are cosmetic only.
