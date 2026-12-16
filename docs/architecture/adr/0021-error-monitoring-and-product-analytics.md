# 0021. Error monitoring (Sentry) and product analytics (PostHog)

- Status: Accepted (the projects and keys are the owner's to set)
- Date: 2026-11-26

## Context
Before a paid launch the team needs to know two things it could not see: when the product breaks for someone (a 500, a failed worker round, a browser error), and where people drop between building a plan and coming back to save for it. Plausible ([ADR-0018](0018-launch-measurement-and-consent.md)) gives page and conversion totals, not funnels or retention per cohort. The product's rules keep personal data out of logs and third parties.

## Decision
- **Sentry for errors.** The web app uses `@sentry/nextjs`, loaded with a dynamic import only when `SENTRY_DSN` (server) or `NEXT_PUBLIC_SENTRY_DSN` (browser) is set, with tracing off. The API and the worker do not take the Node SDK (it pulled OpenTelemetry into the dependency graph); a small reporter in `packages/application/src/monitoring/report.ts` posts a Sentry envelope with the error's name, message and stack frames only. It never sends the request body, headers, cookies or the user.
- **PostHog for product analytics.** `posthog-js`, loaded only when `NEXT_PUBLIC_POSTHOG_KEY` is set, with autocapture and session recording off. It keeps its id **in memory until the visitor accepts** the consent banner (the same banner as the Meta Pixel), then in a cookie. It receives only the named events from `lib/analytics.ts`, never with personal data or amounts: the five of ADR-0018 plus `plan_built`, `trip_created`, `savings_goal_set`, `savings_checkin`, `member_invited`, `member_joined` and `pass_bought`. *Amended 2026-11-28 (owner decision, #190):* before the visitor answers the banner, and after Reject, PostHog counts anonymous visitors in its **cookieless mode** (`cookieless_mode: 'on_reject'`, no cookie and no browser storage; PostHog tells visitors apart with a privacy-preserving hash on its servers), instead of keeping an id in memory. After Accept it keeps its id in a cookie as before. The project uses the EU host with "Discard client IP data" on. Each event carries only the page's `locale`; the team's browsers send nothing ([`analytics.md`](../../engineering/analytics.md)).
- **Off unless configured.** Without the settings nothing loads and nothing is sent.

## Alternatives considered
- **The Sentry Node SDK in the API and worker:** it brought a second copy of OpenTelemetry and broke the database types; the envelope is a documented, stable format and a few dozen lines.
- **Plausible goals only:** no funnels, cohorts or retention.
- **Self-hosted PostHog or GlitchTip:** more to run before there are users; both remain possible later by changing the host or DSN.

## Consequences
- The privacy policy must name Sentry and PostHog (owner review).
- Errors handled as product answers (404, 409, 422) are not reported; only unexpected ones are.
- The admin metrics screen (planned) reads the database, so it does not depend on PostHog being configured.

## Later changes
- #170 ([ADR-0031](0031-partner-links-and-metrics.md)): the admin metrics screen is built and reads the database.
- #207 (#190) and #217 (#192): two more events for the interest list ([ADR-0037](0037-interest-list.md)), `lead_submitted` (the form is sent) and `lead_captured` (the address is confirmed). A browser marked with `?interno=1`, or an admin's, sends nothing.
- #210 (#204): a confirmation or reset email that fails is reported as `EmailDeliveryFailed` with its template and error code only.
- 2026-12-08 (the owner's decision): the PostHog project lives in the owner's existing organization on PostHog's **US** cloud, not on the EU cloud the setup steps first named. The default `NEXT_PUBLIC_POSTHOG_HOST` is `https://us.i.posthog.com` ([steps](../../engineering/analytics.md#steps-for-whoever-has-posthog-access)). Nothing else changes: the same named events, cookieless until consent, no IP kept.
- 2026-12-01 (#247, the owner's decision of 2026-11-30): no invite token, shared-trip slug, trip id or handle leaves in an address. Every address sent to PostHog, Plausible or Sentry goes through one scrubber (`apps/web/lib/safe-url.ts`), Plausible is sent from the page instead of its script, the Meta Pixel stays silent on such addresses, and Sentry keeps no IP, cookies or headers but the user agent ([analytics](../../engineering/analytics.md#what-leaves-in-an-address)).
