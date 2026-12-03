# 0004. Money as integer minor units with FX provenance

- Status: Accepted
- Date: 2026-11-07

## Context
The product is global, with USD as the default currency and user-selectable currencies. Expenses happen in many currencies. The prototype stored everything in BRL with fixed rates, which is unacceptable.

## Decision
- `Money = { amountMinor: bigint, currency: ISO4217 }`, with per-currency exponents and no floating point.
- Original amounts are always kept. Trip totals use converted amounts that reference an `ExchangeRate` record (rate, source, timestamp).
- Rates can be live, locked or manual. Paid expenses lock their rate by default.
- Formatting combines the user's locale with the data's currency, independently of each other.
- Details live in [`../money.md`](../money.md).

## Consequences
Every finance feature handles conversion explicitly. A small, well-tested `Money` module in `packages/domain` is an early M2 deliverable.

## Later changes
- #19: the `Money` module is built (`packages/domain/src/money/`).
- #83: a cost keeps its conversion provenance on its own row (`expense.fx_rate` as an exact decimal string, `fx_source`, `fx_as_of`) instead of referencing a separate `ExchangeRate` record. The person types the rate (source `manual`); live and locked rates, and a worker that fetches rates, are not built.
- #157 and #160 ([ADR-0020](0020-suggested-plans-and-curated-cost-ranges.md)): suggested plans convert with ECB reference rates (via Frankfurter) recorded with their source and date in `packages/domain/src/suggest/rates.ts`; a trip created from a plan stores that rate as its estimate's provenance.
- #162 ([ADR-0023](0023-free-plan-trip-pass-and-prices-in-reais.md)): prices are set in USD or BRL; the price currency follows the person's chosen currency, never their language or country.
- 2026-12-02 ([ADR-0043](0043-trip-cost-estimates-and-starting-currency.md)): the price currency follows the person's language, not their chosen currency.
