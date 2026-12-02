# 0039. Native apps: bearer sessions through the web origin

- Status: Accepted
- Date: 2026-11-30

## Context

The owner pulled the Expo apps (ADR-0002) forward to now (#235). A native app has no browser cookie jar and sends no `Origin`. ADR-0010 put the API behind the web origin and said a native client would need "its own token flow; revisit then". ADR-0034 keeps the API private: only `web` is public, and the rate limits trust `X-Real-IP` from Railway's edge. Better Auth refuses any POST that carries a `Cookie` without a trusted `Origin`, and an app scheme (`globetrot://`) cannot be a trusted origin (its URL origin is `"null"`). The language of a new account and of auth emails came only from the `globetrot_locale` cookie.

## Decision

- **Same origin as the browser.** The apps call `https://<web domain>/api/auth/*` and `/v1/*`; `apps/web/proxy.ts` forwards them as it does for the browser. The API stays private and ADR-0034 is unchanged.
- **Bearer session token.** Better Auth's `bearer` plugin, with `requireSignature`. Sign-in answers with the signed session token in the `set-auth-token` header; the app keeps it in the device's secure storage and sends `Authorization: Bearer <token>`. It is the same session row as the cookie: same lifetime, renewal, sign-out and revocation (a password reset ends it). An unsigned or tampered value authenticates nobody. Browsers keep the cookie; nothing about them changes, and the `Origin` check still refuses an untrusted origin on every state-changing request.
- **Language header.** `X-Globetrot-Locale` gives the language of a sign-up and of auth emails when no language cookie is sent. Never `Accept-Language`.
- **Client config.** A public `GET /client-config` on the web returns the feature flags and partner ids the web reads from its environment, so one switch on Railway serves the site and the apps.
- **Push tokens.** The app registers the device's Expo push token (`PUT /v1/me/push-tokens`) after the person allows notifications, and removes it on sign-out. A token moves to the account that registered it last. The export lists the devices without the token; deleting the account deletes them.

## Alternatives considered

- **Public API domain with its own token flow:** breaks ADR-0034's trust model for client addresses and adds a second public surface. Rejected.
- **Better Auth's Expo plugin (cookie stored by the app, `expo-origin`):** needs custom-scheme trusted origins, which our origin parsing turns into `"null"`, and a code change to trust them safely. The bearer token does the same with less surface, and suits other non-browser clients (the future MCP server).
- **Reading `Accept-Language` for the sign-up language:** would change what browsers get; an explicit header changes nothing for the web.

## Consequences

- Every `/v1` operation accepts the cookie or the bearer token; the OpenAPI security scheme says so.
- Users behind one carrier NAT share the per-address sign-in limit (5 a minute); watch it after launch.
- Native Google sign-in (ID token) and Sign in with Apple can use the same bearer answer later.
