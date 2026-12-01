# 0031. Partner links and the internal metrics dashboard

- Status: Accepted (part of the gap plan the owner approved on 2026-11-26; partner accounts are the owner's)
- Date: 2026-11-27

## Context
Two gaps from the review: revenue beyond subscriptions (people leave Globetrot to book tours and stays anyway), and no way for the owner to see whether the product works (activation, retention, sharing) without a third-party tool being configured.

## Decision
- **Partner links:** on a stop's card, "Tours in {place}" (GetYourGuide search with `partner_id`) and "Stays in {place}" (Booking.com search with `aid`); on Today, the insurance and eSIM suggestions link to the partner pages the owner configures. Every link is labelled as a partner link that may earn a commission, opens the partner's own page and carries `rel="sponsored"`. No price is shown: prices are the partner's. Without the setting a link does not appear. Settings (web, read per request): `GETYOURGUIDE_PARTNER_ID`, `BOOKING_AID`, `PARTNER_INSURANCE_URL`, `PARTNER_ESIM_URL` (https only).
- **The internal dashboard** (`/app/admin/metrics`, `GET /v1/admin/metrics`): counts straight from the database: accounts (total, verified, new), trips (active, created by source: the landing's plan, an example, by hand), trips saving monthly, check-ins per week, the retention of accounts that signed up 8 to 16 weeks ago (active in weeks 1, 4 and 8, from the audit log), invites and joins with joins per inviter, referrals, paying accounts and passes. Only verified accounts listed in `ADMIN_EMAILS` see it; everyone else gets "not found". Nothing returns a person, an email or a trip's content.

## Alternatives considered
- **A partners API with live prices:** needs approved partner accounts and keys; links work from day one.
- **Only PostHog for metrics:** depends on consent and configuration; the database is the source of truth for these counts.

## Consequences
- The owner applies to the partner programmes and sets the ids.
- The dashboard queries are aggregate scans; fine at launch scale, to be moved to a reporting view if they slow down. #202 added no index: its integration test runs every count on a seeded database, and at launch volumes the scans of `user`, `trip` and `interest_list_entry` are cheap; the audit lookups use the existing `(actor_id, occurred_at)` index.
- **Internal and test accounts never count** (#202). An account or interest-list entry is internal when its address is in `ADMIN_EMAILS` or `METRICS_EXCLUDED_EMAILS` (exact addresses or `*@domain`, read at start-up) or on a reserved test domain (`example.com`, `example.org`, `example.net`, `*.test`, `*.example`, `*.invalid`); an entry sent with `internal: true` is internal too. The rule runs inside each SQL query, so no address leaves the database, and every count of the endpoint uses it, the older ones included. An unsubscribed entry is gone, so its `interest.unsubscribe` audit event records its language and whether it was internal at that moment.
- **The pre-sales counts** (#202, defined by the CEO on 2026-11-27): for the last 7 days and the 7 days before, by language: confirmed, pending and unsubscribed leads; sign-ups and how many confirmed their email; activation (a first trip within 7 days, only for accounts at least 7 days old; younger ones are "not yet measurable"); planning intent (trips with a cost or a savings goal); week-1 return (accounts that signed up 7 to 14 days ago and started a session or changed something on day 2 to 7); and confirmed leads and sign-ups by `utm_source` and `referrer_domain`. The exact definitions are in [`api-contracts.md`](../api-contracts.md#the-pre-sales-counts-presales). The sign-up stores the first visit's origin once on the account (`account_origin`) for the last of these.

## Later changes
- #210 (#204): the dashboard also counts the confirmation and reset emails that were not sent, in the last 7 and 30 days (`emailFailures`, from the `email.failed` audit events).
- #195: it also counts the full refunds, partial refunds and disputes Stripe reported in the last 30 days (`paymentIssues`, from the `payment_issue` table). A payment issue names no account, so the internal-account rule of #202 cannot apply to it.
- #202: the internal-account rule and the pre-sales counts (`presales`), above. `/app/admin/metrics` shows them as tables (a column per week and language), and the web sends the visit’s origin with the sign-up and through Google sign-up.
