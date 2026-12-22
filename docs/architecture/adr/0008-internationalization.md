# 0008. ICU-based internationalization

- Status: Accepted; the locale-prefixed marketing URLs were replaced by automatic language detection (the owner's decision of 2026-11-30, see [Later changes](#later-changes))
- Date: 2026-11-07

## Context
The product is global-first. en + pt-BR are required from day one, and more locales must be addable without refactoring, on both web and native.

## Decision
- Messages are ICU MessageFormat catalogs in `packages/i18n` (`en` as source, plus `pt-BR`).
- Web uses `next-intl`. Native uses `use-intl`. Formatting uses `Intl`.
- Locale, currency and country are independent settings.
- Marketing URLs carry locale prefixes. The app takes the locale from the user's preference.
- CI fails on missing keys.
- Details live in [`../i18n.md`](../i18n.md).

## Consequences
Every UI PR includes both languages. A translation workflow (human review of pt-BR, AI-assisted drafts for future locales) is defined when the third locale is added.

## Later changes
- Built: the catalogs in `packages/i18n` with a CI check of keys, placeholders and tags (#21), `next-intl` on the web (#51), and the same catalogs for emails.
- Marketing URLs never got a locale prefix. The landing is one address (`/`, canonical, no `hreflang`); until 2026-11-30 it was shown in the stored or cookie language, and a visitor whose browser preferred the other supported language was offered it once (#119). A link can name its language with `?lang=` (#119, #141). Only the public itineraries have one address per language, with `hreflang` (`/roteiros/…` and `/itineraries/…`, [ADR-0028](0028-public-itineraries-and-story-card.md), #167).
- #242: the Expo app (`apps/mobile`) uses `use-intl` with the same catalogs, and sends its language to the API in `X-Globetrot-Locale` ([ADR-0039](0039-native-clients-bearer-sessions.md)).
- **2026-11-30, the owner's decision: the site detects the language instead of locale-prefixed marketing URLs.** The prefixes were never built (the landing, the account pages and the app share one address per page), so the owner chose that the site should understand the person's language without them choosing. For someone with no explicit choice, the language is the browser's `Accept-Language` (negotiated with `negotiateLocale`), then, when the browser names no supported language, the visitor's country from the edge's `cf-ipcountry` header (a Portuguese-speaking country gives `pt-BR`), then English. An explicit choice always wins and is kept: a signed-in user's stored language, the language switch and `?lang=` links (both stored in the language cookie). The detected language is never stored, so a later change of the browser's language still applies. The one-time language offer was removed: it could no longer differ from the page. Pages that name their language keep it: the public itineraries at their Portuguese and English addresses (with `hreflang`) and the shared trips' images. The API gives a new account and its first email the same detected language ([ADR-0012](0012-email-delivery-and-verified-sign-in.md), note of 2026-11-30). Pages now vary by `Accept-Language` and country, which is safe because every page was already rendered per request and sent `private, no-store`, so no shared cache keeps one; the landing's social image, which Next marks `public`, answers `Vary: Accept-Language, CF-IPCountry`. Consequences: search engines, which send no `Accept-Language` and mostly crawl from the United States, index the English landing (the itineraries stay the pages meant to rank in Portuguese); and the country step only works when traffic passes through Cloudflare's proxy, which production does not use today (DNS only, [launch runbook](../../engineering/launch-runbook.md)). Rules: [business rules](../../product/business-rules.md#locale-and-currency); mechanics: [`../i18n.md`](../i18n.md#web-integration-appsweb).
- 2026-12-21, the owner's decision: link previews (X, WhatsApp and others) are in Portuguese, since their programs state no language; people are still shown their own.
- 2026-12-01 (#250): the detection above is built: `detectLocale` in `@globetrot/i18n`, used by the web's `chooseLocale` (`apps/web/i18n/locale.ts`) and by the API for a new account and its first email (`apps/api/src/auth.ts`). The country step stays idle until the owner puts the domain behind Cloudflare's proxy ([current state](../../agents/current-state.md#owner-dependent-items)).
