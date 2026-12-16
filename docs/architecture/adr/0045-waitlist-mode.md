# 0045. Waitlist mode: sign-up and payments closed, the interest list open

- Status: Accepted (the owner asked for it on 2026-12-12)
- Date: 2026-12-12

## Context
Production runs Stripe in test mode, so the plan buttons led to a sandbox checkout that charges nothing and looks real. The owner does not want visitors there yet, nor new accounts: until launch, anyone interested should leave their email instead. The interest list ([ADR-0037](0037-interest-list.md)) already collects emails with consent and double opt-in, and the Privacy policy names it.

## Decision
- **One switch, `FEATURE_WAITLIST`**, read on `web` and `api` (on only for exactly `true`, like the other flags; set the same value on both). Off by default, so local development, the tests and the end-to-end journeys keep signing up.
- **No new accounts.** The API refuses `POST /api/auth/sign-up/email` with `403 SIGN_UP_CLOSED` before anything is looked up, so the answer is the same for an address with an account and one without. A Better Auth `user.create.before` hook refuses every other way an account could be made, so a first Google sign-in lands on `/login?error=...` with no account. Existing accounts sign in, by password or Google, as before.
- **No payments.** Checkout and the billing portal answer `503`, as when Stripe is not configured. Stripe's webhook stays on, so an event for something already paid is still applied.
- **The interest list is open** whatever `FEATURE_INTEREST_LIST` says, since it is where every sign-up and plan button leads.
- **The web:** `/signup` shows the interest list (with its unchanged consent wording) instead of the form, so every "start" button on the site leads there without touching it. The landing's plan and pass buttons say "Join the waitlist" and go to `/signup`. The sign-in page's link says the same, and a failed Google sign-in explains that new accounts are not open yet. Inside the app, the plan page and the trip pass card show "Payments are being switched on. Nothing is charged yet." instead of a buy button.
- **The native apps** read `features.waitlist` from the client config (ADR-0039). Their screens are not changed here: the API's refusals already hold for them.

## Alternatives considered
- **Unset the Stripe keys in production:** closes payments, but the buttons stay and lead to an error, and sign-up stays open.
- **Separate switches for sign-up and payments:** nothing needs one without the other before launch; one switch is one thing to forget.
- **A new `/waitlist` page:** every existing link (landing, itineraries, emails, ads) goes to `/signup`; showing the list there covers them all.

## Consequences
- Turning it on is the owner's: `FEATURE_WAITLIST=true` on `web` and `api` in Railway, then a restart. Turning it off restores sign-up and checkout with nothing else to change.
- People who left their email are on the list; inviting them when sign-up opens is a campaign, which needs the owner's yes ([ADR-0037](0037-interest-list.md)).
- The landing's hero and suggestion buttons keep their wording ("Try free" and the like) and lead to the waitlist page.

## Later changes

- 2026-12-12. The v0.8.0 release (#337) includes waitlist support (#336). The redesigned landing passes the flag to pricing (#340). The default stays off.
