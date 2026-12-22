# Store release (Google Play first, App Store later)

What goes into the store listings and forms, and the order of a first release. The build and submit commands are in [`mobile.md`](mobile.md#builds-and-releases-easjson); billing setup is in [`../integrations/revenuecat.md`](../integrations/revenuecat.md). Copy follows the rules in `AGENTS.md`: it sells what Globetrot does for the traveller, never internal rules, and has no em dash.

## Identity

| | |
|---|---|
| Name | Globetrot (if taken in a store: `Globetrot: Travel Planner`) |
| Package and bundle id | `br.com.globetrot.app` (permanent) |
| Category | Travel & Local (Play), Travel (App Store) |
| Contact | the owner's email; website `https://globetrot.com.br` |
| Privacy policy | `https://globetrot.com.br/privacy` (published) |
| Account deletion | In the app: Profile, Settings, Your data. On the web: Settings. By email: the contact above. Give Google `https://globetrot.com.br/delete-account` as the deletion URL: it needs no sign-in and says how, what is deleted, what is kept and for how long (the page opens in the visitor's language) |
| Ads | None |
| Price | Free to download; in-app purchases (plans, credit packs, trip pass) |

## Listing text

### English

- **Short description (80 characters at most):** Plan your trip on a map, see what it costs and how much to save each month.
- **Full description:**

  Globetrot is where your next trip comes together.

  Pin every stop on a world map and follow the airmail route from city to city. Each place keeps its own notes, photos and to-dos.

  See what the trip costs and how much to set aside each month to get there. The answer updates as your plan changes, and a weekly nudge keeps you on track.

  Plan together: invite the people who are coming, share the costs and see how much each one has saved.

  Ask Pip for ideas and a day-by-day plan. Pip only suggests: you review every change before it touches your trip, and you can undo it.

  Every step of your preparation earns a stamp in your passport, and every country you visit adds a visa to it. Keepsakes to enjoy, not official documents.

  Free to start. Explorer and Voyager add more trips, more Pip credits and your trips without internet.

### Portuguese (Brazil)

- **Descrição curta (até 80 caracteres):** Planeje a viagem no mapa e veja quanto custa e quanto guardar por mês.
- **Descrição completa:**

  O Globetrot é onde a sua próxima viagem ganha forma.

  Marque cada parada em um mapa-múndi e acompanhe a rota aérea de cidade em cidade. Cada lugar guarda suas notas, fotos e tarefas.

  Veja quanto a viagem custa e quanto guardar por mês para chegar lá. A resposta se atualiza conforme o plano muda, e um lembrete semanal mantém você no caminho.

  Planejem juntos: convide quem vai, divida os custos e veja quanto cada um já guardou.

  Peça ideias e um roteiro dia a dia ao Pip. O Pip só sugere: você revisa cada mudança antes de ela mexer na viagem, e pode desfazer.

  Cada etapa do preparo vira um carimbo no seu passaporte, e cada país visitado soma um visto. Lembranças para curtir, não documentos oficiais.

  Grátis para começar. O Explorer e o Voyager trazem mais viagens, mais créditos do Pip e suas viagens sem internet.

### Assets

| File | Use |
|---|---|
| `apps/mobile/store/store-icon-512.png` | Play's 512 x 512 icon |
| `apps/mobile/store/feature-graphic-{pt-BR,en}.png` | Play's 1024 x 500 feature graphic, one per language |
| `apps/mobile/store/screenshots/{pt-BR,en}/` | Six 1080 x 1920 screenshots per language: real captures of the app from a CI journey, with a caption (`captions.json`) |

`apps/mobile/store/build.mjs` draws all of them. For the screenshots, download a `journey-*` artifact of the Android workflow and run `node apps/mobile/store/build.mjs --shots <its folder> --locale pt-BR` (then `en`).

## Play Console forms

### Data safety

| Data | Collected | Shared | Why | Notes |
|---|---|---|---|---|
| Name, email address | Yes | No | Account management, app functionality | From sign-up or Google |
| User IDs | Yes | No | Account management, purchases | Our random user id, also known by RevenueCat |
| Purchase history | Yes | No | App functionality | Through Google Play and RevenueCat; never card numbers |
| Photos | Yes (optional) | No | App functionality | Photos the person adds to a stop; metadata removed |
| Other user-generated content | Yes | No | App functionality | Trips, stops, notes, lists, costs, Pip requests |
| Device or other IDs | Yes (if notifications are on) | No | App functionality | The Expo push token, deleted at sign-out |
| Location | No | | | The app does not read the phone's location; map coordinates come from places the person picks |
| Crash logs, diagnostics | No for now | | | Becomes "Yes, not shared" if Sentry is added to the app |

Everything is encrypted in transit. People can ask for deletion (in the app, on the web or by email). Data is not sold. Service providers that process data for Globetrot (Railway, Resend, Geoapify, DeepSeek for Pip, Expo, RevenueCat) are processors, not third parties that receive it for their own use.

### App content

- Target audience: 18 and over (the privacy policy and plans are written for adults; no content for children).
- Ads: none. News app: no. Government app: no. Health: no.
- Content rating questionnaire: no violence, sexual content, profanity, drugs or gambling. **Users can share content: yes.** Trips are private by default, but a person can open a trip to anyone with its link (title, stops, nights, never their name) and invite people by link to plan it together. There is no public feed or chat: the community is off until `FEATURE_COMMUNITY` is turned on, and the form must be answered again then. Sharing the phone's location with others: no. Digital purchases: yes.
- Financial features: none beyond purchases through the store.
- Permissions: `POST_NOTIFICATIONS` (the only one asked, after the onboarding and explained first), `INTERNET` and `VIBRATE` (both granted at install). No location, camera, microphone or storage. Compare with the uploaded build (App bundle explorer, Permissions): libraries may add install-time ones, such as Google Play's billing.
- Account access for the reviewers: a test account with a verified email, a trip with stops and a few costs; give the credentials in the console, never in the repository.

## App Store forms (when iOS ships)

- App Privacy: the same table as Data safety; data is "linked to the user", not used for tracking.
- Sign in with Apple: required next to Google sign-in, so the iOS build ships without Google until it exists.
- Subscriptions: price after the trial, auto-renewal and how to cancel are on the offer screen; Terms and Privacy links are there too; "Restore purchases" is in the offer and Profile.
- Account deletion in the app: Profile, Settings, Your data.
- Review notes: the test account, and that purchases need the store's sandbox.

## iPhone without a Mac

Nothing here needs a Mac. Checked on 2026-12-21; the only fixed cost is Apple's US$99 a year.

1. **Check it compiles and opens, free:** run the *iOS simulator* workflow on GitHub ([mobile.md](mobile.md#the-iphone-app-in-ci)). Its pictures were good on 2026-12-22.
2. **Use it in the browser, free:** `npx eas-cli build -p ios --profile ios-simulator` builds in the cloud with no Apple account. Upload the result to [Appetize](https://appetize.io) to use it in the browser (30 minutes a month free).
3. **Enrol** in the [Apple Developer Program](https://developer.apple.com/programs/enroll/) on the web, as a person (US$99 a year, identity check; it can take days in Brazil). An iPhone, even borrowed, helps when the web check fails.
4. **Sign and build:** `npx eas-cli build -p ios --profile production`. EAS creates the certificates after an Apple sign-in in the terminal.
5. **Send:** `npx eas-cli submit -p ios` works from Linux, with an App Store Connect API key. The build shows up in TestFlight, which installs it on real iPhones.
6. **Before the review:** Sign in with Apple (or leave Google sign-in out of the iOS build), the same products in App Store Connect and RevenueCat with `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, screenshots of 1206 x 2622, and the forms above.
7. Ask for the **Small Business Program** (a lower commission) before the first sale.

What is missing without an iPhone: trying a purchase, notifications and the feel of the gestures on a real one. Ask a tester with an iPhone to do it through TestFlight.

## First release, in order

1. The owner creates the Play developer account, the payments profile (reais, 15% fee tier) and the testers' list ([the owner's guide](https://claude.ai/artifact/NMDcex9QEaow7zi1dP6UXo)).
2. `npx eas-cli init`, then `npx eas-cli build -p android --profile production` with the EAS variables set (`EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GEOAPIFY_API_KEY`, `EAS_PROJECT_ID`).
3. Upload the first `.aab` by hand to the internal test track (the Play API refuses a first upload), then create the closed test with at least 12 testers (invite 15 to 20: someone always leaves); the 14 days start when the 12th joins. People in the closed test already pay for real, unless they are on the license testers' list.
4. Fill in the listing, Data safety and content rating from this page, set up the products and trial offers ([revenuecat.md](../integrations/revenuecat.md)), and submit for review.
5. After 14 days, apply for production access; later builds go with `npx eas-cli submit -p android --profile production`.
6. JavaScript-only fixes go out with `npx eas-cli update --channel production`; anything native needs a new build.

## Not in the app yet

- Error reporting (Sentry) in the app: it adds a native module and needs the owner's DSN; add it after the first build runs, then flip "Crash logs" above.
- Sign in with Apple (with the iOS release).
