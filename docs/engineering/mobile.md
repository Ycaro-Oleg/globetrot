# Mobile app (Android and iOS)

`apps/mobile` (`@globetrot/mobile`) is the Expo app ([ADR-0002](../architecture/adr/0002-monorepo-and-stack.md)). It reuses `@globetrot/domain`, `@globetrot/i18n` (namespace `mobile`), `@globetrot/tokens` and `@globetrot/api-client`. It calls the public web origin like the browser does, with a bearer session token ([ADR-0039](../architecture/adr/0039-native-clients-bearer-sessions.md)). The milestone is "Native apps (Expo)" (#235 to #240).

## Stack

| Piece | Choice |
|---|---|
| Framework | Expo SDK 58, React Native 0.88 (New Architecture), Expo Router (`src/app/`) |
| Data | TanStack Query over `@globetrot/api-client`, token added by `src/lib/api.ts` |
| Session | Bearer token in `expo-secure-store` (`src/lib/session.tsx`); a `401` signs the app out |
| Language | `use-intl` with the shared catalogs; Hermes gets `Intl.PluralRules` / `Intl.Locale` polyfills when missing (`src/lib/intl-polyfills.ts`) |
| Look | Tokens `day` and `red-eye` (`src/lib/theme.tsx`); fonts from `@expo-google-fonts/*`; motion with Reanimated 4 (press scale 0.97, layout entrances), always with a reduced-motion path |
| Notifications | `expo-notifications`; the token goes to `PUT /v1/me/push-tokens` after the person allows them |
| Shell | `Screen` (header, back, footer above the keyboard, pull to refresh), `Sheet`, `Snackbar` (with Undo), `ListRow`, `Icon` in `src/components/`; writes go through `useAction` (`src/lib/use-action.ts`), which says what failed |
| Builds | GitHub Actions compiles and drives the Android app on every PR ([below](#the-android-app-in-ci)); EAS Build makes the store builds (cloud: no Mac and no Android Studio needed), EAS Submit, EAS Update |

## Screens (phase 2, #236)

First run: `welcome` → `onboarding` (questions with emoji cards, feature screens built from real UI: the map with an airmail route, the savings answer, planning together, Pip or stamps; after the destination, "Where do you leave from?" with the domain's `HOME_CITIES`, Brazil's first in Portuguese, which adds the way there)  → `offer` → `sign-up` → `verify` (signs in by itself when the person comes back from the email; the address is kept on the phone and the password in memory only, so if Android closed the app it asks just for the password) → `notifications` (explains, then the system prompt) → the tabs. The answers become the first trip (`POST /v1/trips/from-suggestion` with `origin`, idempotent) and stay on the phone otherwise. The savings answer is `estimatePlan`, the same calculation as the web's onboarding and the trip it creates. Amounts start in the language's currency (reais in Brazilian Portuguese, else US dollars; ADR-0043) until the person picks one; Discover creates trips in the person's currency (`useOwnCurrency`: Settings, else the language's).

Tabs follow the web's phone navigation: Trip, Discover, Profile. Also `trips`, `settings` (language, currency, theme, notifications, export, account deletion, legal links), `sign-in`, `recover`.

The offer shows Explorer (yearly chosen), Voyager one tap away and the trip pass, always with the store's own prices; a trial is promised only when the store gives this person one. When nothing is on sale (no RevenueCat key in the build, or no offering yet) it shows what the free first week has, with no price. The end of the first run (`src/lib/enter-app.ts`) clears the screens behind it, so back leaves the app, and then opens the link the person arrived with.

## Store purchases (#237, [ADR-0042](../architecture/adr/0042-store-billing-through-revenuecat.md))

- `src/lib/purchases.ts`: RevenueCat with our user id (`identify` after sign-in, `forget` on sign-out), the plans from the current offering, one-time products, `buyPlan`, `buyOnce`, `restore`, `manageSubscriptions`. Every purchase or restore ends with `POST /v1/me/billing/store-sync`.
- The offer shows the store's price; signed out, the choice is kept and the sheet opens right after sign-up (the funnel returns to `/offer`). Profile shows who charges the plan, "Manage in Google Play", the credit packs and the trip pass (`src/components/pass-sheet.tsx` asks which trip it is for).
- `catchUp` runs once per opening: when the store has a plan for this account and the server does not know it, the server reads the store again.
- Off until `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` / `_IOS_KEY` are set: nothing is sold then. Setup: [`revenuecat.md`](../integrations/revenuecat.md).

## Continue with Google (Android, #237)

- `src/lib/google.ts` and `src/components/google-button.tsx`: on sign-in and sign-up, when the server offers Google and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set. The ID token goes to `/api/auth/sign-in/social`; Google counts as a confirmed email, so the funnel goes on at once.
- Needs a development or store build (the native module is not in Expo Go) and the Android OAuth client in Google Cloud ([authentication](../architecture/authentication.md#native-apps-bearer-token)).

## The trip and the map board (#238)

- `src/app/board.tsx`: a full-screen native map (MapLibre, `src/components/board/map-view.tsx`) with the board's Atlas style recoloured by `restyleSpec` from `@globetrot/client-core` (the same palettes as the web), airmail arcs and a pin per stop. A sheet over it holds the route as a list, the non-map path; it is dragged or moved with buttons between three heights. A stop opens on its own (`stop-details.tsx`): nights, order, visited, directions, notes, photos, places, to-dos, remove. Search adds a stop (`/v1/places/search`); the crosshair pins the exact point (`/v1/places/reverse`).
- Edits save by themselves (`src/lib/route-store.ts`, `PUT /v1/trips/{id}/destinations`): one save at a time, sent when the person pauses, leaves or puts the app away, kept and tried again when it fails. They live in memory, so an edit made offline is lost if Android closes the app.
- The web preview has no native map (`map-view.web.tsx`): it shows the list alone.
- Tiles come from Geoapify with a key of its own, `EXPO_PUBLIC_GEOAPIFY_API_KEY` (the site's key is held to its domain). Without it, or without a connection, the map draws the countries from `assets/countries.json` (Natural Earth 1:50m, public domain, simplified to 0.03° and without the smallest islands).
- The trip's home (`src/app/(tabs)/index.tsx`): cover, the four tools, and what matters now. Before the trip it is "This week": days left, the amount to put aside, the streak and a one-tap check-in (`/v1/trips/{id}/habit`).
- Shared view logic lives in `packages/client-core`: the web board and the app import `arcBetween` and the map palettes from it.

## Money, lists, passport and Pip (#239)

- `src/app/budget.tsx`: the savings answer recomputed with the domain's rule as the monthly amount changes (`livePlan` and `chartBars` from `@globetrot/client-core`, moved out of the web's `budget-plan.ts`), the web's money charts drawn with `react-native-svg` (`src/components/money-charts.tsx`: how the savings grow from `GET /v1/trips/{id}/savings/history` plus the plan, against the trip total; how much is settled, each status with its glyph and word; where the money goes, a bar per category with its share; the numbers from `savingsSeries`, `statusRows` and `categoryRows`, moved from the web to `@globetrot/client-core`), one sheet to add, edit or remove a cost (other currencies need a rate), with Undo. Typed amounts go through `src/lib/amounts.ts`, which reads "1.500,50" and "1,500.50".
- `src/app/lists.tsx`: the four checklists (tick, add, remove, a suggested starter list from the shared `listsPage.suggestions`), the nine readiness stamps with their state (never by colour alone), a celebration with a haptic when a stamp is earned, and the passport (commemorative visas, decorative).
- `src/app/pip.tsx`: optional, behind the server's `pip` flag (`/client-config`). Ask in your own words, tick which changes to apply, apply, discard or undo; strings are the web's `pipPage`. A request waits up to 90 s. Every answer can be reported (`POST /v1/pip/proposals/{proposalId}/report`, table `ai_report`), which Google Play asks of apps with generated content.
- `src/components/group-money-card.tsx` (each person's part and your own savings on a shared trip, ADR-0025), `miles-card.tsx` (balances and miles for the trip, ADR-0030) and `share-card.tsx` (the private public link through the share sheet, ADR-0028) reuse the web's strings (`groupMoney`, `miles`, `tripHub.share`).
- The stop card (expanded stop on the board) also holds its photos, the places to see and the to-dos. Photos (`src/lib/photos.ts`, like the web's `lib/upload.ts`): the system photo picker (no camera or microphone permission: the `expo-image-picker` plugin blocks both), resized to 2048 px and re-encoded as JPEG on the phone with `expo-image-manipulator` (which leaves the metadata behind), uploaded to `POST /v1/media` with the bearer token through `expo-file-system`, shown with `expo-image` and the same header.
- Sign-in and sign-up have a "Show password" switch (`PasswordField`).
- The trip's home also shows **Until departure** (`departure-card.tsx`, ADR-0044): the dated steps from `GET /v1/trips/{id}/departure`, ticked with `PUT .../departure/{step}`; the free plan sees the next step and a line about the rest that leads to the pass. The first day is set on the itinerary (`start-date-field.tsx`: the system date dialog on Android, inline on iOS, `PATCH /v1/trips/{id}`, and it can be removed).
- Sharing also hands the 1080×1920 stories image of the public link (`/t/{slug}/story`) to the share sheet.

## Offline reading (#239, [ADR-0027](../architecture/adr/0027-offline-reading.md))

- `src/lib/offline.ts`: the trip's reads (`trips`, `destinations`, `budget`, `expenses`, `checklist`, `habit`, `me`, `visas`) are kept on the phone with TanStack Query's persister (AsyncStorage), for a week, so the screens open without internet. Writes need a connection.
- Only while the plan includes it: the free week and paid plans (`billing.access` is not `free`); on the free plan nothing is kept and what was kept is removed. Everything is wiped on sign-out. The session token is never in this cache (it stays in secure storage).
- A trip pass on a free account keeps that trip only.

## Notifications (#237, [ADR-0040](../architecture/adr/0040-push-notifications.md))

- The prompt comes after the onboarding; a granted permission registers the device (`PUT /v1/me/push-tokens`), sign-out removes it.
- The worker and the API send through Expo Push: the weekly saving nudge, "your free week ends soon", the trip countdown (30, 7 and 1 day before) and "someone joined your trip". Texts are in the `push` catalog.
- A tap opens the screen in `data.path` (only screens the app knows, `src/lib/notifications.ts`). In the foreground a banner shows, without sound.
- Settings has two switches: the weekly reminder (`weeklyReminder`, also the email) and trip notifications (`tripNotifications`).
- Android needs Firebase credentials on the EAS project (`eas credentials`); iOS needs the Apple push key. Neither is on Railway.

## Links that open the app

People send trips by WhatsApp, so the app opens the same `https://globetrot.com.br` links as the site (Android App Links):

| Link | Screen |
|---|---|
| `/t/{slug}` | `src/app/t/[slug].tsx`: the public itinerary ([ADR-0028](../architecture/adr/0028-public-itineraries-and-story-card.md)), readable signed out, with "Copy this itinerary" (`POST /v1/trips/from-share`) |
| `/app/invite/{token}` | `src/app/app/invite/[token].tsx`: who invited and to what, then join ([ADR-0024](../architecture/adr/0024-trip-members.md)). The preview needs an account |

- **Sending invites:** `src/app/people.tsx` (members, roles, the share sheet, open invites, leaving) mirrors the web's members card.
- **Which addresses:** `intentFilters` in `app.config.ts`, with `autoVerify`. The pattern is the prefix plus exactly 22 characters (the length of a slug or a token), so `/t/{slug}/story` (an image) and every other page stay in the browser. If a story link arrives anyway, `src/app/+native-intent.ts` opens it in the browser.
- **Signed out:** `src/lib/pending-link.ts` keeps the last link for a day while the person signs up: an itinerary in AsyncStorage, an invite in secure storage, because its token lets its holder join (never log it). The end of the sign-up calls `takePendingLink()` once and opens the path it returns.
- **Verification:** Android reads `https://globetrot.com.br/.well-known/assetlinks.json` when the app is installed. The web answers it from `ANDROID_APP_FINGERPRINTS` ([configuration](configuration.md#web-appsweb)); unset, it is an empty list and links open in the browser.
- **Turning it on (once):** Play Console, *Test and release > App integrity > App signing*: copy the SHA-256 of the **app signing key** and of the **upload key** and set both, comma-separated, on the web service. A build signed with another key (EAS `development` or `preview`) needs its own from `eas credentials`. Then reinstall the app and check with `adb shell pm get-app-links br.com.globetrot.app` (it should say `verified`).

## Running it

Nothing native is built on the development machine (WSL memory): GitHub Actions compiles every PR and EAS makes the store builds.

```bash
pnpm --filter @globetrot/mobile test        # Jest (jest-expo) + React Native Testing Library
pnpm --filter @globetrot/mobile typecheck
pnpm --filter @globetrot/mobile lint
pnpm --filter @globetrot/mobile doctor      # expo-doctor: dependency and config checks
```

- **A quick look in a browser:** `pnpm --filter @globetrot/mobile web` (react-native-web; a preview for layout, not a product). Native-only pieces (secure storage, notifications) use web stand-ins (`*.web.ts`).
- **On an Android phone:** download the `globetrot-phone` artifact of the last Android workflow run and install the APK (copy it to the phone and open it, or `adb install -r`). It talks to production and is signed with a debug key, so uninstall it before installing the Play version. A `development` build with `pnpm --filter @globetrot/mobile start --tunnel` reloads as you code.
- **iOS without a Mac:** the `ios-simulator` profile builds an unsigned simulator app (no Apple account), which runs in a browser on Appetize; real iPhones need the Apple Developer Program and TestFlight. The whole path: [`store-release.md`](store-release.md#iphone-without-a-mac).

## The Android app in CI

`.github/workflows/android.yml` runs on pull requests that touch the app (and by hand, *Run workflow*):

| Job | What it gives |
|---|---|
| Build (phone) | Release APK for real phones, against production. Artifact `globetrot-phone` |
| Build (emulator) | The same app for the emulator, against the job's own servers |
| Build (bundle) | Proves that the Play format compiles. EAS makes the one that is uploaded |
| Journey (pt-BR and en, and pt-BR dark with large text) | `apps/mobile/e2e/run.mjs` starts the API and the web app, installs the APK on an Android 15 emulator and runs the Maestro flows in `apps/mobile/e2e/flows/` in order: sign-up to a planned trip, then every screen. Artifacts `journey-{locale}-{light,dark}`: a screenshot of each screen, the device log and the servers' log |

- The flows take their texts from the catalogs, so a copy change does not break them. A crash or a freeze of the app in the device log fails the job even when the flow went on.
- The builds have no store, map or Google keys, so purchases, detailed tiles and Google sign-in are not covered there.

## The iPhone app in CI

`.github/workflows/ios.yml` compiles the app on GitHub's own Macs and opens it on an iPhone simulator, with no Mac, Apple account or signing. It runs by hand (*Actions → iOS simulator → Run workflow*), takes about half an hour, sometimes after a queue, and leaves the pictures (`ios-screens`) and the app for a simulator (`globetrot-ios-simulator`). The first run passed on 2026-12-22, up to the savings answer: this build talks to production, so it stops before the sign-up.

`react-native-purchases` stays on **11.x** until Expo's Swift Package Manager support leaves preview: version 12 cannot be installed on iOS with CocoaPods, which Expo uses. On Android both bring the same store library.

## Settings

Read in `app.config.ts`, set as EAS environment variables (or a local `.env` in the app folder, never committed).

| Variable | Default | What it does |
|---|---|---|
| `EXPO_PUBLIC_API_ORIGIN` | `https://globetrot.com.br` | The public web origin the app calls (`/api/auth/*`, `/v1/*`, `/client-config`) |
| `EAS_PROJECT_ID` | unset | The EAS project, from `eas init`: turns on push tokens and EAS Update |
| `EXPO_OWNER` | unset | The Expo account that owns the project |

Feature flags and partner ids come from the web's `GET /client-config`, so a flag switched on Railway reaches the apps without a release.

## Builds and releases (`eas.json`)

| Profile | What | Use |
|---|---|---|
| `development` | Dev client, internal APK | Day-to-day work with `expo start` |
| `preview` | Release APK, internal | Quick checks on the owner's phone |
| `ios-simulator` | Unsigned simulator app | iOS look without a Mac or an Apple account (Appetize) |
| `production` | AAB (Android), store build (iOS), build number from EAS | The stores |

```bash
npx eas-cli login                                         # the owner, once (types their own password)
npx eas-cli init                                          # once: creates the project, gives EAS_PROJECT_ID
npx eas-cli build -p android --profile production
npx eas-cli submit -p android --profile production        # after the first upload, done by hand in Play Console
npx eas-cli update --channel production --message "…"     # JavaScript-only fixes, no store review
```

- **Google Play:** a personal account must run a **closed test with at least 12 testers, opted in for 14 days in a row**, before it can ask for production. The first AAB is uploaded by hand in Play Console; after that `eas submit` (with a Google service account key stored on EAS) sends builds to the internal track.
- **App Store:** the Apple Developer Program (US$99 a year), then `eas build -p ios` and `eas submit -p ios` with an App Store Connect API key stored on EAS (no password shared). TestFlight, then App Review.
- Both stores need the published privacy policy (`/privacy`), the data-safety / App Privacy answers and a way to delete the account (Settings in the app, and the web's Settings).
- `runtimeVersion` follows the native fingerprint, so an update only reaches builds with the same native code.

## Store release

Listings, store forms and the order of a first release: [`store-release.md`](store-release.md).

## Rules

- No secret in the app: everything in `EXPO_PUBLIC_*` and `/client-config` is public by design.
- Prices in the app come from the store (its own price string), never typed into a component.
- Every screen in both languages; interactive elements have a role and a label; touch targets are at least 44 pt; status never by colour alone; reduced motion keeps opacity and drops movement.
- Copy sells what Globetrot does, never internal rules, and has no em dash.
