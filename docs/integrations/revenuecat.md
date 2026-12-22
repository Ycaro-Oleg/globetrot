# RevenueCat (store purchases in the apps)

[ADR-0042](../architecture/adr/0042-store-billing-through-revenuecat.md). The phone apps sell Explorer and Voyager (with the store's 7-day free trial), credit packs and the trip pass through Google Play and, later, the App Store. RevenueCat validates the purchases; the API reads them and applies them like Stripe's.

## How it fits

```text
App ──(RevenueCat SDK, logged in with our user id)──► Google Play / App Store
                     │
RevenueCat ──webhook──► https://<web domain>/v1/webhooks/revenuecat ──► API: read the subscriber, apply payment events
App ──after a purchase or a restore──► POST /v1/me/billing/store-sync ──► the same, right away
```

- Code: `apps/api/src/revenuecat.ts` (adapter, product mapping), `packages/application/src/billing/payment-events.ts` (applying), `apps/mobile/src/lib/purchases.ts` (the app).
- `apps/mobile/src/lib/use-store.ts` is what the screens use (offer, Profile): the catalog for this person, buying and restoring.
- Prices shown in the app come from the store. The table in [business rules](../product/business-rules.md#plans-trial-and-pip-credits) is what the owner mirrors in each store.

## Product ids

| What | Google Play | App Store |
|---|---|---|
| Explorer monthly / yearly | subscription `explorer`, base plans `monthly` and `yearly` (RevenueCat reads `explorer:monthly`) | `explorer_monthly`, `explorer_yearly` (one subscription group) |
| Voyager monthly / yearly | subscription `voyager`, base plans `monthly` and `yearly` | `voyager_monthly`, `voyager_yearly` (same group) |
| 50 / 200 Pip credits | in-app products `credits_50`, `credits_200` (consumable) | consumables `credits_50`, `credits_200` |
| Trip pass | in-app product `trip_pass` (consumable) | consumable `trip_pass` |

Each subscription base plan gets an **offer with a 7-day free trial phase**, for new customers only (Play: eligibility "New customer acquisition", never "Developer determined", which Google lists to everyone, so the app would promise a trial to people who already used it; App Store: an introductory offer, free, 1 week).

## Switching it on (the owner)

1. Create a RevenueCat project and add an **Android app** with the package `br.com.globetrot.app`. Connect Google Play with a service account that has the financial permissions RevenueCat lists, and turn on real-time developer notifications (RevenueCat gives the Pub/Sub topic).
2. In Play Console, after the first build with billing is uploaded to a test track, create the products and offers above. Add your Google account as a **license tester** (Setup → License testing) to buy without being charged.
3. In RevenueCat: entitlements `explorer` and `voyager`; one offering `default` (current) with the four subscription packages; import the three one-time products.
4. Webhook: Integrations → Webhooks → URL `https://globetrot.com.br/v1/webhooks/revenuecat`, and an **Authorization header value** of at least 16 random characters.
5. Railway, `api` service: `REVENUECAT_SECRET_KEY` (Project settings → API keys, a secret key) and `REVENUECAT_WEBHOOK_AUTH` (the same value as in step 4). Redeploy.
6. EAS environment variables: `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (the Android app's public SDK key) and, with iOS, `EXPO_PUBLIC_REVENUECAT_IOS_KEY`. Build again.
7. Test: install from the Play test track with the license tester, open the offer, start the trial, then check Profile shows Explorer "charged by Google Play" and the web's plan page says it is managed in Google Play.

## What the app does

- **Who buys:** the SDK is configured once per process. Signed out, it is opened without an id, only to show prices; signing in always logs the account in (`identify`), signing out logs it out. Nothing is bought until that login worked, so no purchase lands on an anonymous id.
- **Before an account:** the choice (plan and period, or the pass) is kept, and the purchase sheet opens once by itself after the sign-up.
- **Never twice:** a plan or a pass is sold only while `GET /v1/me/billing` says the account has no paid plan; it is asked again at the tap.
- **Free trial:** the words "free for N days" appear only when the store returns a free phase for this person (Google Play lists a "New customer acquisition" offer only to who can take it; on iOS the eligibility is asked apart). Otherwise the button says "Subscribe" with the price.
- **Trip pass:** the offer lists it under Explorer (which stays the one chosen) and Profile sells it to whoever has no plan. Bought, it is a pass credit: the app asks which trip gets it (`POST /v1/trips/{id}/pass/redeem`), and "Use my pass" stays in Profile and on the offer while `passCredits` is above zero.
- **Answers told apart:** bought; paid but the server has not heard yet; pending (Pix or cash in Google Play); already owned (Restore purchases); on another Globetrot account; connection lost on the way (it may have been charged); failed.
- **Nothing to sell** (no key in the build, no current offering, or products not in the store yet): the offer shows no price, no store terms and no trial, only what the first week has. A connection error is not this case: it offers to try again.

## Rules worth remembering

- One plan per account: a store purchase never replaces a running Stripe plan.
- A store plan is changed or cancelled in the store; deleting the account does not cancel it (the app says so).
- A trip pass bought in a store becomes a pass credit with 50 Pip credits.
