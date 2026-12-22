# 0042. Store billing in the apps through RevenueCat

- Status: Accepted
- Date: 2026-12-01

## Context

The owner chose to charge in the phone apps through the stores (Google Play first, App Store when iOS ships): people already have a card in Play, and the stores require their own billing for digital plans and credits sold in an app. The owner also chose the store's 7-day free trial on Explorer (highlighted) and Voyager, offered right after the onboarding (2026-11-30). Plans, credits and passes are already modelled for Stripe (ADR-0019, ADR-0023, ADR-0033), and payment events are applied "as the provider says it is now".

## Decision

- **RevenueCat** sits between the apps and the stores. The app logs in to RevenueCat with our user id and buys through its SDK; RevenueCat validates receipts and keeps each subscriber's state. It is free up to US$2,500 a month of tracked revenue, then 1%.
- **Server side:** a webhook `POST /v1/webhooks/revenuecat` (trusted by the shared secret RevenueCat sends in `Authorization`) and `POST /v1/me/billing/store-sync` (the app calls it after a purchase or a restore). Both read the subscriber from RevenueCat's REST API and turn it into the existing payment events: the plan (its status from expiry, cancellation and billing issues), credit packs, and the trip pass as a **pass credit** (a store purchase cannot name a trip). Each payment applies once (`rc:<transaction>`).
- **`subscription.provider`** says who charges: `stripe`, `play_store` or `app_store`. One plan per account: a store event never replaces a running Stripe plan. Account deletion cancels only Stripe plans; a store plan is cancelled in the store, and the app says so.
- **Prices in the app are the store's own** (its price string), set by the owner in each store to mirror `PLAN_TERMS`. Product ids: `explorer_monthly`, `explorer_yearly`, `voyager_monthly`, `voyager_yearly` (on Play `explorer:monthly`, and so on), `credits_50`, `credits_200`, `trip_pass`.
- **Settings:** `REVENUECAT_SECRET_KEY` and `REVENUECAT_WEBHOOK_AUTH` on the API (both or neither); the app's public SDK keys `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` and `EXPO_PUBLIC_REVENUECAT_IOS_KEY` on EAS. Without them the app's trial button explains that purchases come later, and nothing is charged.

## Alternatives considered

- **Google Play Billing and StoreKit directly** (receipt validation, Play RTDN, App Store Server Notifications): weeks of work and two integrations to keep current. Rejected for now; RevenueCat can be dropped later without changing the payment events.
- **Selling only on the web and letting the apps read the plan:** no store commission, but the owner expects higher conversion with the card already in Play, and store rules limit pointing to outside purchases.

## Consequences

- The store's commission (15% for subscriptions and small developers) applies to sales in the apps.
- The owner sets up products, the free-trial offers and the RevenueCat project; the Privacy Policy lists RevenueCat.
- **Refunds in a store:** a refunded plan reaches us as the subscriber's new state. A refunded credit pack or trip pass simply leaves RevenueCat's list, so the webhook's `CANCELLATION` for that product is what takes it back, by the store's transaction id (`rc:<transaction>`), once: the credits still unspent, and the pass, used on a trip or not. Same rule as a full refund in Stripe.

### Details settled when the adapter was checked against RevenueCat's own documentation (2026-12-22)

- **Google Play plans** are listed by subscription (`explorer`) with the base plan in `product_plan_identifier`; webhook events write `explorer:monthly`. Both are read.
- **A failed renewal** keeps the plan 3 more days, as everywhere. When the store's own grace is longer, the plan lasts as long as the store's, so set 3 days in the store. A period that ended with the renewal not reported yet counts the same, because Google can take hours to report it, and so does the plan we keep while no event has come at all: it holds up to 3 days past its period, and the web sells no second plan meanwhile.
- **One plan per account, two providers:** late news about an old Stripe plan never replaces a running store plan. When a store plan takes the place of a Stripe plan whose renewal is failing, that one is canceled at Stripe first; if Stripe does not confirm, nothing changes and RevenueCat delivers the event again. The Stripe customer id is kept. Checkout on the web refuses a plan (`422`, `store_plan_running`) while a store plan runs; credits and passes are still sold.
- **A purchase moved to another account** (`TRANSFER`, a restore on the same phone): both accounts are read again, and the one it left loses the plan at once. An empty answer from RevenueCat on any other event changes nothing.
- **Referral reward** ([ADR-0029](0029-referrals.md)): the friend's store trial is not a payment; the first charged period is.
- **Known gap:** a plan bought in a store while a Stripe plan runs is not applied. When the Stripe plan ends, the store plan comes in with RevenueCat's next event or the app's next sync.
