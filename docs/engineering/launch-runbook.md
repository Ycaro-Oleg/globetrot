# Launch runbook

How to put Globetrot in production on Railway ([ADR-0034](../architecture/adr/0034-hosting-on-railway.md)), and what must be true before the first visitor arrives. Every setting is described in [`configuration.md`](configuration.md); secrets live only in Railway's service variables, never in the repository, a document or a chat.

**Status (2026-12-23):** production is live on Railway at globetrot.com.br and deploys from `main` (release v0.14.0). The steps below set up an environment from scratch. Not confirmed in the repository: the database's daily backups and a restore test, and the client address check (step 5 of section 4; `infra/scripts/check-client-address.mjs` runs it, built in #253 for #194). v0.6.0 added settings production can set (v0.7.0 to v0.7.8, v0.10.0 to v0.12.0 added none; v0.13.0 reads the optional `ANDROID_APP_FINGERPRINTS` on `web`; v0.14.0 added none): `METRICS_EXCLUDED_EMAILS` (api), `FEATURE_INTEREST_LIST` read by the api too, `EXPO_ACCESS_TOKEN` (optional), and two more Stripe webhook events, `charge.refunded` and `charge.dispute.created` ([stripe](../integrations/stripe.md#switching-it-on-the-owner-in-the-stripe-dashboard-test-mode-first)). What is still open for the owner is tracked in [current-state](../agents/current-state.md#owner-dependent-items).

## 1. Decisions only the owner can make

Nothing below can be done by an agent. Rows marked done are in place in production.

| Item | What is needed |
|---|---|
| Hosting and domain | Done: Railway, at globetrot.com.br (the domain's DNS on a provider that allows a CNAME at the root, such as Cloudflare; Railway issues TLS) |
| Database | Railway PostgreSQL 17 with PostGIS on a volume (running); daily backups switched on and a restore tested (not confirmed) |
| Google sign-in | Done: a Google OAuth client, with `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the api; the owner confirmed it works in production on 2026-11-30 |
| Email | Resend: a verified sending domain (SPF, DKIM, DMARC), an API key with sending access as `RESEND_API_KEY` (api and worker), and `EMAIL_FROM` |
| Photo storage | A Railway Bucket, private, with its credentials in `S3_*` |
| Pip | Done: the DeepSeek key is set and `FEATURE_PIP` is on in production (the owner confirmed on 2026-11-30 that the key needs no rotation, #199). Pip runs on DeepSeek only; `ANTHROPIC_API_KEY` stays unset ([ADR-0022](../architecture/adr/0022-backup-ai-provider.md)) |
| Measurement | Sentry and PostHog projects ([ADR-0021](../architecture/adr/0021-error-monitoring-and-product-analytics.md)); for ads, Plausible and a Meta Pixel ID ([ADR-0018](../architecture/adr/0018-launch-measurement-and-consent.md)). The PostHog dashboard, its filters and marking the team's devices with `?interno=1`: [analytics](analytics.md) |
| Legal | Done for now: the Terms and Privacy (`legal.*` in the catalogs) are published without the facts not decided yet (refund policy, governing law, retention periods, minimum age, provider regions). Add them and a legal review when ready |
| Payments | Stripe account (Brazil), test keys first; the Price ids, the webhook endpoint (with `charge.refunded` and `charge.dispute.created` among its events) and the coupons; live keys only when ready to charge ([steps](../integrations/stripe.md#switching-it-on-the-owner-in-the-stripe-dashboard-test-mode-first)) |

## 2. Services on Railway

One project, region US East. The three app services are created from the GitHub repository, branch `main`, with an empty root directory (the Dockerfiles build from the repository root).

| Service | `RAILWAY_DOCKERFILE_PATH` | Port | Health check | Notes |
|---|---|---|---|---|
| `Postgres` | none (PostGIS template or `postgis/postgis:17-3.7` with a volume) | 5432 | — | Others read `${{Postgres.DATABASE_URL}}`. Backups: the volume's Backups tab, daily |
| Bucket | none (Railway Bucket) | — | — | Private. Its Credentials tab gives the `S3_*` values; `S3_FORCE_PATH_STYLE=false` (try `true` if uploads fail) |
| `api` | `apps/api/Dockerfile` | 4000 | `/ready` (checks the database) | **Pre-deploy command: `node dist/migrate.js`** (applies migrations, safe to repeat). No public domain. `CLIENT_IP_HEADER=x-real-ip` |
| `worker` | `apps/worker/Dockerfile` | — | none | Hourly housekeeping, the free-week emails and the weekly reminders ([ADR-0017](../architecture/adr/0017-worker-housekeeping.md)); one instance |
| `web` | `apps/web/Dockerfile` | 3000 | `/` | The only public service, on the custom domain. `API_INTERNAL_URL=http://${{api.RAILWAY_PRIVATE_DOMAIN}}:4000`. `NEXT_PUBLIC_*` values are **build arguments**: change one, redeploy |

The browser reaches `/api/auth/*` and `/v1/*` through the web service ([ADR-0010](../architecture/adr/0010-web-proxies-the-api.md)). The worker can reuse the API's values with references such as `${{api.RESEND_API_KEY}}`.

There is no tile server to run: the map's tiles come from Geoapify's hosted service (its `osm-bright` style, keyed by the public `NEXT_PUBLIC_GEOAPIFY_API_KEY`, in `apps/web/app/app/board/map-canvas.tsx`), and place search goes through the api to Geoapify's API (`GEOAPIFY_API_KEY`). The self-hosted Protomaps tiles that [ADR-0003](../architecture/adr/0003-map-stack.md) planned were never built.

## 3. Settings that production refuses to start without

- **API:** `DATABASE_URL`, `BETTER_AUTH_SECRET` (32+ characters, not the dev one), `BETTER_AUTH_URL` (https, the public web origin), `RESEND_API_KEY` (or `SMTP_HOST`), `EMAIL_FROM`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (not the dev pair), `CLIENT_IP_HEADER` (`x-real-ip` on Railway).
- **Worker:** `DATABASE_URL`, the same `S3_*`, `RESEND_API_KEY` (or `SMTP_HOST`), `EMAIL_FROM` and an https `BETTER_AUTH_URL` (the trial emails and the weekly reminders).
- **Web:** `API_INTERNAL_URL`. Not enforced at start: without it the web looks for the API at `http://localhost:4000`, and every signed-in page fails.
- Optional: `GEOAPIFY_API_KEY` (place search; without it search says it is unavailable) and `NEXT_PUBLIC_GEOAPIFY_API_KEY` (map tiles, restricted to the domain; without it the map does not load), `DEEPSEEK_API_KEY` with `DEEPSEEK_MODEL=deepseek-flash`, the `STRIPE_*` group, `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAILS` and `METRICS_EXCLUDED_EMAILS` (the dashboard and the accounts it never counts), `WIKIMEDIA_USER_AGENT` (the app's name and a contact) and `PEXELS_API_KEY` (destination photos), `EXPO_ACCESS_TOKEN` (api and worker, only with Expo's enhanced push security), `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`, `NEXT_PUBLIC_META_PIXEL_ID`, and the flags `FEATURE_PIP` and `FEATURE_COMMUNITY` on the web and `FEATURE_INTEREST_LIST` and `FEATURE_WAITLIST` ([ADR-0045](../architecture/adr/0045-waitlist-mode.md): sign-up and payments closed) on **both** the web and the api, each with the same value on both (each off unless `true`).
- Resend API: `RESEND_API_KEY=<the re_ key>` on the api, and `${{api.RESEND_API_KEY}}` on the worker. Railway's trial plan blocks outgoing SMTP, so email goes over Resend's HTTPS API; `SMTP_*` stays only as the development fallback. The free plan sends 100 emails a day; move to a paid plan before the weekly reminders reach about 80 people, since they go out on the same day.

## 4. First deploy, in order

1. Create the database and the bucket; deploy the API (its pre-deploy command runs the migrations first).
2. Check the API's deploy logs show the migrations and that `/ready` passed the health check.
3. Deploy the worker, then the web with its build arguments; add the custom domain to the web service and its CNAME in DNS (proxy off, "DNS only").
4. Smoke test on the real domain: sign up with a real inbox, confirm the email, create a trip from the landing calculator, add a stop, a cost and a photo, ask Pip (if on), invite a second account, export your data, delete a test account.
5. **Client address check:** run `node infra/scripts/check-client-address.mjs https://<domain>` (Node 24, no secret, no account; repeat it after every deploy). It prints each status code and `PASS` (exit 0) or `FAIL` (exit 1); it refuses `http://` except for localhost. An agent runs it against production only with the owner's approval (given on 2026-11-27 for QA, with a made-up account). By hand, the same check is: send six wrong sign-ins to `https://<domain>/api/auth/sign-in/email` with a made-up account, each with a different made-up `X-Real-IP` **and** a different made-up `X-Forwarded-For` header in the same request (for example `X-Real-IP: 203.0.113.1N` and `X-Forwarded-For: 198.51.100.1N` for N = 1 to 6). The sixth must answer `429`, and the API logs must not contain "Rate limiting could not determine a client IP" (a `429` with that warning comes from one bucket shared by every visitor, not from your address). If either fails, Railway's edge is passing the client's header through and the rate limits can be bypassed: stop and fix the trust model ([authentication](../architecture/authentication.md#which-client-address-counts-trust-model)) before opening.
6. Check that responses are compressed (`content-encoding: br` or `gzip` on `/` and `/world-halftone-blue.svg`) and that the landing loads under 2.5 s on a phone.
7. Point ads and posts aimed at Portuguese speakers to `https://<domain>/?lang=pt-BR`; an ad for one example can go straight to `https://<domain>/signup?next=%2Fapp%2Ftrips%3Fexample%3Dportugal&lang=pt-BR` (and English ones to `?lang=en`): the page opens in that language with no extra click ([`i18n.md`](../architecture/i18n.md)). Without `lang` the page follows the visitor's browser language; the next step of that detection, the visitor's country, reads Cloudflare's `cf-ipcountry` and so stays idle while the record is "DNS only" (switching the proxy on changes the client address the API sees: repeat step 5 and the trust model first).
8. Check response headers on `/` (`Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`) and that the consent banner appears only with a Pixel ID.

## 5. After launch

- Watch the API and worker logs in Railway: they carry kinds and counts only, never personal data. Errors also reach Sentry when `SENTRY_DSN` is set.
- Backups: confirm the first daily backup of the database volume and a restore into a scratch database. Buckets have no backup on Railway; add a second copy when photos grow.
- Reports in the community have no staff queue yet; three distinct reports hide a post ([ADR-0013](../architecture/adr/0013-community.md)). The community stays off (`FEATURE_COMMUNITY` unset) until it has enough people.
