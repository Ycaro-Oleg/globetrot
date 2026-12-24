# Analytics: events, the team's traffic and the PostHog dashboard

How Globetrot measures the product without personal data, how the team's own visits stay out of the numbers, and which dashboard answers "how is the business doing, and where do we act" in the pre-sales phase. Decisions: [ADR-0018](../architecture/adr/0018-launch-measurement-and-consent.md) (Plausible, the Meta Pixel, consent) and [ADR-0021](../architecture/adr/0021-error-monitoring-and-product-analytics.md) (PostHog). Settings: [`configuration.md`](configuration.md#web-appsweb). Code: `apps/web/lib/analytics.ts` (the events, the exclusion of the team's devices, the visit's origin), `apps/web/lib/safe-url.ts` (the scrubber every address goes through) and `apps/web/app/analytics.tsx` (loading the tools, consent and the banner).

**The owner creates the PostHog project** (and Plausible and the Pixel, if wanted) and sets the keys in Railway; the team never creates accounts or handles keys. Nothing loads, and nothing is sent, until a key is set.

## What is sent

| Event | When | Counted once per |
|---|---|---|
| `cta_click` | a planning action on the landing (header, hero, below the map, closing section or sticky button), a plan offer or a sign-up action on a shared trip | click |
| `plan_built` | the landing calculator shows a plan | plan shown |
| `estimate_shown` | the onboarding reaches the trip's price | price shown |
| `plan_saved` | the action to sign up and save the landing plan | click |
| `sign_up` | an account is created with email and password, or with Google (Google sends a new account to `/welcome` first, which leaves the event for the next page) | tab (a second submit does not count) |
| `first_trip` | onboarding finished, the trip exists | trip |
| `trip_created` | a trip exists: created on the trips page, in onboarding, or from a landing plan after sign-up (a copied example is not counted) | trip |
| `savings_goal_set` | a monthly saving amount above zero is saved (onboarding, a landing plan, the budget) | trip |
| `savings_checkin` | a weekly check-in is saved on Today | check-in |
| `member_invited`, `member_joined` | an invite link is created; Join is pressed on an invite (counted on the click, even when the join is then refused) | action |
| `trip_shared` | a public link is turned on or sent | action |
| `trailer_played` | "Watch the trip" opens the trailer, on the trip's page or on a public link | opening |
| `trailer_finished` | the trailer reaches its last scene | opening |
| `trailer_video_made` | "Save the video" finished a file | video |
| `trailer_video_sent` | that file was shared through the phone's sheet, or downloaded | video |
| `pass_bought` | the return from a paid trip pass checkout | trip |
| `pass_offer_seen` | the one-line pass offer after a positive answer is shown (on the Budget or under the plan until departure) | trip and place, per tab |
| `pass_offer_click` | its "See the pass" link is followed | click |
| `reach_shown` | "Where can I go?" (`/pra-onde-da`, `/where-can-i-go`) answers the visitor's own numbers, not its example | page shown |
| `reach_shared` | its answer is passed on: the share sheet, WhatsApp, the copied link or the story image | click |
| `lead_submitted` | the interest list form ([#192](https://github.com/Ycaro-Oleg/globetrot/issues/192)) is accepted (landing or a public itinerary) | submit |
| `lead_captured` | the person presses "Confirm my email" on the email's link (`/list/confirm`) and the entry is confirmed; not for "already confirmed", nor for a team or test entry (the API's `internal`). Sent with the page's address as `/list/confirm` (the token is scrubbed, below); never to the Meta Pixel | tab |

- **The only property is `locale`** (`en` or `pt-BR`, the page's language), on every PostHog and Plausible event and pageview; the Meta Pixel's events carry none. Plausible receives it as a custom property, pageviews included.
- **No token, trip id or handle ever leaves in an address:** every address goes through one scrubber first, and the Meta Pixel, which cannot be scrubbed, stays silent where it would need it ([below](#what-leaves-in-an-address)).
- **Never sent:** email, name, account or trip id, an invite token or a shared trip's slug, a community handle, trip content (page titles included), amounts, the full referrer address, an IP address or a cookie to Sentry. No autocapture, no session recording, no identified people (`person_profiles: 'identified_only'` and nothing calls `identify`).
- **Once per action.** `track(event, once)` remembers `event:once` in the tab's `sessionStorage` (`globetrot.tracked`, the last 50), so a re-render, a reload or a back button never counts the same action twice. Actions that finish on the server (a trip created, onboarding finished) leave the event in the short-lived `globetrot.events` cookie (two minutes, readable by the page, event names and the trip id only); the next page sends it and clears it.

## What leaves in an address

Some addresses hold a secret or name someone: an invite link (`/app/invite/<token>`: whoever has it can join the trip), a shared trip (`/t/<slug>`: the slug is the key that opens the trip, and turning the link off revokes it, so it is treated as a secret even though the page is meant to be passed on), a trip (`/app/trips/<id>`), a community post or person (`/app/community/p/<id>`, `/app/community/u/<handle>`), the `token` of the list emails' links (`/list/confirm`, `/list/unsubscribe`) and of the password reset, and a page that carries any of these in `next` (`/login?next=/app/invite/<token>`, `/signup?next=…`, `/email-verified?next=…`). One scrubber, `apps/web/lib/safe-url.ts`, makes every address safe before it leaves:

- **The path:** a secret or identifying part becomes a placeholder: `/app/invite/:token`, `/t/:slug`, `/app/trips/:id`, `/app/community/p/:id`, `/app/community/u/:handle`, and in the API paths of Sentry's breadcrumbs `/v1/invites/:token`, `/v1/shared/:slug` and `/v1/community/people/:handle`. Any other part shaped like an id (a UUID, such as `/v1/trips/:id/expenses/:id`) or a token becomes `:id` or `:token`. Pages are still counted, one row per kind of page; the public itineraries (`/itineraries/<destination>`, `/roteiros/<destino>`) keep their names.
- **The query string** is dropped, except the `utm_*` tags and `next`, which is scrubbed the same way (`/login?next=/app/invite/:token`). The fragment is dropped.

| Where | What it receives |
|---|---|
| PostHog | Its `before_send` (`prepareEvent`) scrubs every address property: `$current_url`, `$pathname`, `$referrer`, `$initial_*`, `$session_entry_*` and `$prev_pageview_pathname`, also inside `$set` and `$set_once`. The page title (`title`, which on a shared trip is the trip's name) is dropped. Only pageviews, page leaves and the events above leave: heatmaps, exception capture, web vitals and dead clicks are switched off in the app and their events dropped, whatever the project's settings say (a heatmap is keyed by the raw address). The feature-flag request is off too: it would send the raw first address outside `before_send`, and the app uses no flags |
| Plausible | Plausible's script is not loaded (it sends the raw address and referrer). The page sends each pageview and event to Plausible's events API itself, `/api/event` on the host of `NEXT_PUBLIC_PLAUSIBLE_SRC`, with the scrubbed address and referrer and the `locale`. Like Plausible's script, it sends nothing from a local address or an automated browser |
| The Meta Pixel | It always sends the raw address and referrer, so it sends nothing while either shows something the scrubber would hide: a secret in the path, a `next` that carries one, a list or reset link, a `token` or `ref` parameter, what a person saves ("Where can I go?"), or an id in the query. Its own automatic sending is off (no PageView on load or on each navigation, no automatic events or page metadata); the page sends one `PageView` per page and the conversions, only from an address that shows nothing. Campaign tags and click ids (`fbclid`) do not stop it |
| Sentry, browser and server | `beforeSend` and `beforeBreadcrumb` scrub the event's address, the request path Next.js reports (`contexts.nextjs.request_path`), the transaction name, any address in the message, and every breadcrumb's address (`apps/web/instrumentation-client.ts`, `apps/web/instrumentation.ts`). The request keeps only its address, its method, the `User-Agent` and the scrubbed `Referer`: no cookies (the selected trip, a landing plan), no other header (Next's router state carries the page's ids), no body, no query string. No IP address and no user |

The visit's origin ([below](#where-a-visit-came-from)) keeps its landing path through the same scrubber.

## Keeping the team's traffic out

A browser that is the team's sends **nothing** to PostHog, Plausible or the Meta Pixel, on any page, and loads none of them.

- **`?interno=1` on any page** marks the browser (for example `https://globetrot.com.br/?interno=1`). No account needed. `?interno=0` clears the mark. The mark lives in the browser's `localStorage` (`globetrot.internal`). A marked browser shows a small note under the page: "This device is not counted in Globetrot's statistics." Clearing site data also clears the mark.
- **Admin accounts** (`ADMIN_EMAILS`): when a signed-in page opens, the browser asks the admin dashboard's endpoint (`GET /v1/admin/metrics`) once per account and visit (an admin signing in after another account on the same tab is asked about too; the tab keeps only the account id it last asked about, never sent anywhere). It answers only admins (everyone else gets "not found"), and an admin's browser is then marked as above, so it stays out **also after signing out**. Only the very first page of an admin's first sign-in on a new browser can slip through before the answer arrives: mark new devices with `?interno=1` first.
- **QA and bot test accounts** cannot be filtered by account in PostHog, because no event carries one. Their browsers open `/?interno=1` before testing, and their scripts do the same.
- Every phone, laptop and browser profile of the team needs the mark once.
- **The mark is a client-side switch, not a security boundary** (CTO's note). It lives in the browser, anyone who knows `?interno=1` can set it on their own device, and clearing site data removes it. That is acceptable because it only keeps a device out of the counts: it opens nothing and changes no data. Do not use it for anything that needs trust; a number that must be exact (accounts, leads, payments) comes from the database (`/app/admin/metrics`; leads join it with #202).

## How visitors are counted

- **Before an answer to the banner, and after Reject**, PostHog runs in **cookieless mode** (`cookieless_mode: 'on_reject'`, `opt_out_capturing_by_default` until the visitor accepts): no cookie and no storage; PostHog makes a privacy-preserving hash on its servers to tell visitors apart. **After Accept** it keeps its id in a cookie and `localStorage` and recognises the visitor on later visits.
- **The PostHog project must have cookieless mode switched on**, or PostHog drops every cookieless event (`posthog-js` 1.451.2 documents this). That is a step for whoever has PostHog access, below.
- **What the number means:** "unique visitors" counts people who accepted once each; those who did not are counted by PostHog's hash, which can count one person more than once over a long period (a new device, a new network). Read weekly visitors as close to, and possibly a little above, the real number of people. **Decided by the owner on 2026-11-28** (#190; ADR-0021 amended).
- Ad blockers stop all three tools: every number here is a floor for visits and a ceiling for nothing.

## Where a visit came from

On the first page of a visit the web keeps its origin in the tab's `sessionStorage` (`globetrot.origin`): `utm_source`, `utm_medium`, `utm_campaign`, the referring **domain** only (empty for a direct visit or from the site itself), and the landing path cut to two segments and scrubbed like every address (so no token in a path is kept: a shared trip's link becomes `/t/:slug`). Each value is cut to 100 characters. No cookie, no id, and it is gone when the tab closes. It is not sent to any analytics tool; the interest list sends it with the lead ([#191](https://github.com/Ycaro-Oleg/globetrot/issues/191), [#192](https://github.com/Ycaro-Oleg/globetrot/issues/192)), and `readVisitOrigin()` reads it. The sign-up form sends it too, as the new account’s `origin`, and the Google button carries it through the Google flow (#202; stored once, only for a new account). The interest list form sends it as `origin` (`leadOrigin()` in `lib/leads.ts`: `utm_source`, `utm_medium`, `utm_campaign`, `referrer_domain`, `landing_path`, empty values left out, and anything the API would refuse dropped so the lead still goes through), together with `internal: true` from a marked device. Interest-list events are never sent to the Meta Pixel.

**Short links.** `globetrot.com.br/viajar` is the landing at a short address, for replies on X: no tags to read in the post. The origin of a visit that starts there is `utm_source=x`, `utm_medium=resposta`, `utm_campaign=organico` (`apps/web/lib/short-links.ts`), unless the address has its own `utm_source`. PostHog gets no such tags: there, filter by the path `/viajar`. The page names itself as its address, so it has its own card on social networks, and asks search engines not to list it.

## The pre-sales dashboard

Defined by the CEO for the phase before sales (issue [#190](https://github.com/Ycaro-Oleg/globetrot/issues/190)). Default period: **the last 7 days, compared with the 7 days before**. Every metric can be split by `locale`. "Database" means the owner's dashboard at `/app/admin/metrics`, which is the source of truth for people and accounts; PostHog is the source for visits and clicks.

**The database side is built** (#202): `/app/admin/metrics` shows the pre-sales tables for metrics 2, 3 and 5 to 8, the last 7 days against the 7 before and split by language (`presales` in `GET /v1/admin/metrics`, defined field by field in [api-contracts](../architecture/api-contracts.md#the-pre-sales-counts-presales)): confirmed, pending and unsubscribed leads, sign-ups and the share with a confirmed email, activation, planning intent, week-1 return, and leads and sign-ups by `utm_source` and by referring domain. Internal and test accounts never count (`ADMIN_EMAILS`, `METRICS_EXCLUDED_EMAILS`, reserved test domains, entries sent as internal). ADR-0031's counts stay below them: accounts, trips, check-ins by week, sharing, a retention cohort (accounts that signed up 8 to 16 weeks ago, active in weeks 1, 4 and 8), plans and passes, refunds and disputes, and the emails that could not be sent.

| # | Metric | Question it answers | Exact definition | Source |
|---|---|---|---|---|
| 1 | Unique visitors per day and per week | How many real people reach the site | Unique users with at least one `$pageview` on `globetrot.com.br`, per day and per week, internal traffic excluded | PostHog |
| 2 | Traffic source | Which channel brings people who leave an email | Visits: metric 1 broken down by `utm_source`, then by referring domain, grouped as X (`x.com`, `t.co`, `twitter.com`), search (Google, Bing, DuckDuckGo), direct (no referrer), public itineraries (landing path `/itineraries` or `/roteiros`) and other. Emails and sign-ups: the first-visit origin stored on the lead (#191) and the account (#202) | PostHog; database |
| 3 | **Visitor → confirmed email** (main metric) | Does the landing convince anyone to raise a hand? | Leads confirmed in the period ÷ metric 1 (weekly) | Database (confirmed leads) ÷ PostHog. `lead_captured` (#192) is the PostHog side, for the funnel |
| 4 | Where people give up before the email | At the message or at the form? | `cta_click` ÷ visitors, `plan_saved` ÷ visitors, and `lead_submitted` ÷ visitors, each as unique users who sent the event ÷ metric 1 | PostHog |
| 5 | Sign-ups and % with a confirmed email | Who wants to use it now, and does email confirmation block entry? | Accounts created in the period, and the share of them with a verified email | Database |
| 6 | Activation | Does the product deliver value on the first visit? | % of confirmed accounts that create a first trip within 7 days of signing up | Database |
| 7 | Real planning intent | Who really wants to travel and save? | % of trips with a budget or a savings goal. PostHog side: `plan_built` and `savings_goal_set` | Database; PostHog |
| 8 | Week-1 return | Does it become a habit? | % of accounts that come back between day 2 and day 7 after signing up | Database |

Also on the dashboard:

- **Funnel** (PostHog, unique users, 14-day window): landing `$pageview` → `plan_built` → `sign_up` → `savings_goal_set` → `pass_offer_seen` → `pass_bought`. `savings_goal_set` is the main activation step; `pass_offer_click` ÷ `pass_offer_seen` says whether the offer convinces.
- **Retention** (PostHog, weekly): `savings_checkin` as both the start and the return event.
- **The interest list:** `lead_captured` per week (PostHog) shown next to the confirmed count from the database (#191; on `/app/admin/metrics` since #202), which wins when they differ.

## Steps for whoever has PostHog access

Menu names below are PostHog's at the time of writing; they were not checked against a live project.

1. Create the project in the owner's existing PostHog organization, on PostHog's **US** cloud (the owner's decision of 2026-12-08: one account for their products, so the dashboard is built and read in one place). The app's default host is `https://us.i.posthog.com`, so only `NEXT_PUBLIC_POSTHOG_KEY` needs setting; leave `NEXT_PUBLIC_POSTHOG_HOST` unset.
2. In the project settings, switch on **"Discard client IP data"**, so PostHog does not store the visitor's IP address.
3. In the project settings, **switch on cookieless mode** (server-side hash). Without it, visitors who have not accepted are dropped.
4. In the project settings, set the **internal and test user filter** to keep only events whose `$host` is `globetrot.com.br`. That drops local, preview and staging traffic. Turn the filter on by default for new insights.
5. The team's devices, admin accounts and QA or bot browsers send nothing (see above), so they need no PostHog filter. Make sure each team device opened `?interno=1` once.
   Heatmaps, exception capture, web vitals and dead clicks switched on in the project settings have no effect: the app turns them off and drops their events ([what leaves](#what-leaves-in-an-address)). Session recording stays off too, and feature flags are never requested.
6. Build metrics 1 to 4 as insights with the filter from step 4 on: 1 as a Trends insight on `$pageview`, unique users, daily and weekly; 2 as the same insight broken down by `utm_source` and by `$referring_domain`; 3 and 4 as formulas over unique users of `lead_captured`, `cta_click`, `plan_saved` and `lead_submitted` against metric 1. Add the funnel and the retention above. Compare with the previous period, and add `locale` as a breakdown.
7. Put them on one dashboard named for the phase. Metrics 5 to 8, and the database side of 2 and 3, come from `/app/admin/metrics` (#202).
