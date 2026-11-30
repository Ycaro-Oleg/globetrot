# Design system

Status: **design handoff v2 implemented in the tokens and the shell** (60·30·10; the TopBar), then moved to the white palette in November 2026 (ADR-0035: a light grey page, white cards, near-black for what is selected, one coral action; blue only for the sea and the routes). Typography changed with the owner's approval in November 2026: Bricolage Grotesque for headings, Instrument Sans for the interface. The v2 handoff supersedes `design/reference/claude-design-v1` and the v1.1 tokens; its values (colours, type, radii, spacing, shadows, copy and behaviour) are final unless the handoff lists them as open decisions. The handoff lives outside the repository (the owner's `design_handoff_globetrot_v2` folder: `README.md` plus one `.dc.html` per screen); this doc defines how it becomes a production system.

A short, agent-facing summary of the system sits beside the web app's product brief: [`apps/web/DESIGN.md`](../../apps/web/DESIGN.md) (with [`PRODUCT.md`](../../apps/web/PRODUCT.md)). This doc and the token sources stay canonical.

## Tokens

- One source in `packages/tokens`, written as DTCG-format JSON. It generates:
  - CSS custom properties for web, for both themes: Day (`light`) and Red-eye (`dark`).
  - A typed TS object for React Native (post-MVP).
- Three layers: **primitive** (e.g. `primitive.color.primary`) → **semantic** (e.g. `semantic.color.surface-card`, `semantic.color.cta`) → **component** (only when needed).
- **Roles** (semantic; white palette, November 2026, ADR-0035): `surface-page` `#F3F4F5` (a light grey page), `surface-card` and `input-surface` `#FFFFFF` (white cards, drawer and fields), `hairline` `#E4E6E9`, `input-border` `#CDD1D6`, text `#1C1C1E` / `#4F545A` / `#62676D`; `primary` near-black `#1C1C1E` (active tabs and sections, selected state, links, secondary buttons) with `primary-tint` `#E9EAEC`, `primary-soft` and white `on-primary`; **`cta`** coral `#D63F24` with white `on-cta` (4.6:1), for **exactly one** primary action per view; `savings` green, `expense` red, `warning` amber with their tints; `deep` `#111111` for dark surfaces. Colour comes from the photos, the map and the one coral; the sea and the airmail routes keep their blue (`sea`, `airmail`, `sky`, `land` map to the `ocean` primitives). The v1 role names (`marigold`, `thread`, `airmail`, `rail-*`, `confirmed`, `danger`…) remain as aliases so older screens keep working; `marigold` uses the brighter `coral-bright` `#F75940` so dark ink on it still meets 4.5:1.
- **Everywhere, not only the app:** the landing (a light hero over the blue halftone world, `world-halftone-sea.svg`, so the animated map and its coral routes keep their colour on a bright screen), the sign-in screens and the profile cover (on the grey `world-halftone-ink.svg`), onboarding, the share images (Open Graph, story, itinerary) and the transactional email use the same white palette; the landing's closing band and footer stay charcoal. Any coral background takes white text.
- **Shape:** borders are 1px hairlines (`primitive.border.1`); flat cards have no shadow (`shadow.small`, `shadow.button` and `shadow.postcard` are empty); overlays and menus use `shadow.modal` (`0 20px 50px -12px`, `#111111` at 35%); the coral CTA may use `shadow.cta` (`0 10px 24px -10px`, coral). Only what floats over a photo or the map casts its own soft shadow (the trip cover's card, the plus on a photo, Pip's window and button; below). Radii: pills `radius.pill` (99px: buttons, segmented controls, chips, `component.button-radius`), cards `component.card-radius` (24), modals 24, sheets 22, inputs 12; inside the trip workspace rows, lists, photos and small cards use `radius.12` and the summary and cover cards `radius.16`.
- **Contrast adjustments:** the tertiary text is `#62676D` (5.2:1 on the page, 5.7:1 on white). Small green and red text use the strong shades (`#047857`, `#B91C1C`), which meet 4.5:1; the lighter handoff shades are for fills and large marks. The **red-eye** theme is a neutral charcoal night (`#121212` page, `#1C1C1E` cards, `#F2F2F2` text, light `primary` pills with dark text, coral `#FF8A65`), with no navy; the routes stay light blue. The full map's panels use the same charcoal (`#111111` / `#1C1C1E`).

### Handoff token inventory

| Handoff area | Source groups / notes |
|---|---|
| Day and Red-eye colors | `primitive.color` and `semantic.color`, including paper, cards, ink, rules, ripple, route, blue, land, marigold, mint, status, note, danger, focus and pin aliases |
| Typography | `primitive.font` and `primitive.type`: body/mono families, documented roles, scale endpoints, fluid sizing, weights, line heights, tracking and widths |
| Shape and elevation | `primitive.radius`, `primitive.border`, `primitive.shadow`, plus component radius aliases |
| Spacing, hit areas and layout | `primitive.space`, `primitive.size`, including 44 px controls and the 44 × 50 px map-pin area |
| Motion | `primitive.duration` carries the handoff timings; component implementations must still apply easing and reduced-motion behavior |

The inventory covers the handoff's token-level values, not every one-off prototype illustration dimension. Add a contrast pair whenever a new component uses a text/surface combination not already declared.

### Using and extending tokens

- DTCG-style source files live in `packages/tokens/source`: primitive values, and semantic/component references for each theme. The build emits combined `dist/day.tokens.json` and `dist/red-eye.tokens.json` in DTCG 2025.10 format so aliases resolve within each theme. Colors, font families, pixel dimensions and shadows use structured values. Relative tracking and stretch use numeric ratios; fluid sizes are groups containing minimum, viewport percentage and maximum, composed into CSS by the build. The generator supports this project's subset, not every DTCG feature.
- Run `pnpm --filter @globetrot/tokens build` to resolve aliases into `src/generated.ts` and `dist/tokens.css`. Import CSS from `@globetrot/tokens/tokens.css`; use `data-theme="day"` or `data-theme="red-eye"`. CSS names are `--gt-` plus the dot-separated path with hyphens.
- Add a primitive to the source, then add a semantic or component alias in **both** themes as appropriate. Rebuild and commit the generated TypeScript; generated CSS is a build artifact. An unknown or circular alias fails the build.
- Use `data-always-light` on light surfaces nested inside either theme to re-scope primary, secondary and tertiary text. The rail title is light on the near-black rail in both themes (`rail-title` on `rail-surface`).
- The reference white-on-stamp-red pair is below 4.5:1. Restrict it to text at least 18.67 CSS px and bold (or 24 px regular), and check its 3:1 large-text contrast; ordinary-size controls use the darker accessible red instead.
- `pnpm --filter @globetrot/tokens lint` prints and checks the declared normal-text contrast pairs against 4.5:1 in both themes. New text/surface combinations must be added to `scripts/contrast.mjs`; a passing report only covers those declared pairs. Mint is a fill, not text.
- The standalone bilingual development demo is `packages/tokens/demo/index.html` (serve the package directory over HTTP after building); it shows both themes, keyboard focus, the rail and an always-light surface.


## Components

- **Primitives:** [React Aria Components](https://react-spectrum.adobe.com/react-aria/), unstyled and accessible, with built-in i18n: locale-aware NumberField with currency, DatePicker, RTL support and accessible drag-and-drop.
- **Styling:** Tailwind CSS v4, with `@theme` reading the token CSS variables. Storybook uses `@globetrot/ui/tailwind.css` with the Tailwind Vite plugin; it loads theme and utilities without Preflight. Consumers build token CSS first and configure Tailwind scanning for their own source. Existing component styles use the same generated variables. No third-party kit visuals may show through.
- **Custom components** that carry the identity: `MapPin`, `AirmailRoute`, `StatusMark`, `Stamp`, `Postcard`, `StickyNote`, `JourneyLine`, `AnswerSentence`, `ChangeList`, `BottomSheet`. Built so far: `StatusMark`; the others arrive with the feature that needs them. The generic primitives built so far are Button, TextField, Checkbox, Switch, SelectField, Range, Banner, Modal, SegmentedControl and Toast (`packages/ui/src/index.ts` is the list).
- **Living documentation:** Storybook with the a11y addon. Every component is shown in both themes and both languages.
  - Initial setup: `pnpm --filter @globetrot/ui storybook`, with theme and locale toolbar controls. Button stories cover variants, sizes and pending state; other components and complete interaction testing are still pending #6. CI runs axe for every story in both themes and locales, with keyboard checks for select, checkbox and switch. The thread button uses the darker danger red in Day so ordinary-size white labels meet 4.5:1; Red-eye uses the light danger red with dark ink. Use the locale toolbar to switch the example label. The a11y panel runs on demand; CI runs its own axe checks to avoid concurrent scans. Neither replaces keyboard and screen-reader checks.
- **Icons:** Lucide (`lucide-react`), 20×20, stroke 1.6; only the log-out button uses it so far. Elsewhere small inline SVGs (the trip cover's calendar: 16px, stroke 1.5) and characters (the round plus and its tick, the drawer's « and »).
- **Charts:** Recharts, drawn with tokens ([Money and charts](#money-and-charts-adr-0036)).

### Patterns first used by the account screens (#57)

- **Auth shell.** Two columns above 860px: poster art (a light band with the grey halftone world, `world-halftone-ink.svg`, and a white headline card; no text on the map itself, so contrast never depends on what is behind it) and a white form column at least 25rem wide (the form itself up to 25rem). Below that the art is a 15rem banner (13.5rem from 420px down). The wordmark sits in the form column.
- **Password strength meter.** Four segments (danger, estimate, marigold, confirmed colors) plus the word, inside the field's description so a screen reader reads it with the field. The word is a polite live region that changes only when the level changes. It never blocks submitting; the only rule is length.
- **Form errors.** Per-field error under the field, a summary banner with `role="alert"`, and focus moved to the first invalid field. Server errors map from stable codes, never from server text.
- **Pending submit.** The button's pending state plus an `aria-live` status line; keep the pending button mounted (hidden) when the screen changes after success, because the React Aria pending announcement points back at it.
- **Countdown button.** A disabled ghost button whose label counts down ("Send again in 12s"), enabled when it reaches zero.

### Photos on the trip page (ADR-0038)

The trip's document opens the way a travel magazine opens a story. Photos are hotlinked from Pexels and Wikimedia Commons, stream in after the rest of the page, are credited where they show, and each part is simply left out when its photos are missing (`apps/web/app/app/(trip)/trip/trip-photos.tsx`, styles in `trip.module.css` beside it).

- **Cover** (`.hero`). A banner across the whole content column, flush with the top: it cancels the column's padding through `--content-pad-inline` and `--content-pad-top` (set on the workspace's `.content`: 14px and 0 on a phone, 28px and 24px from 720px). Height `clamp(200px, 30vw, 300px)`. A soft shade rises over the photo's lower half (`rgb(0 0 0 / 0.32)` to transparent) and the credit is a small pill at the top corner (11px white on `rgb(0 0 0 / 0.5)`, one line). The trip's name and dates stand on a card in front of it (`.heroCard`): as wide as the document (46rem at most), over the banner's foot by 104px (72px at 520px and below), `surface-card` with a `hairline` border, `radius.16`, and a soft shadow of its own (`0 22px 48px rgb(0 0 0 / 0.16), 0 4px 10px rgb(0 0 0 / 0.08)`). The name is `clamp(1.75rem, 1.1rem + 2vw, 2.5rem)`; the meta row (`.heroMeta`: a 16px calendar, the dates, "Manage this trip") is `app-body` at `weight-600` in `text-secondary`. While the photos are on their way the banner keeps its room and pulses; without any photo the brand's halftone world (`/world-halftone-sea.svg`) on a `primary-tint` to `surface-page` gradient fills it.
- **"Explore {country}".** A sideways strip of 4:3 photos (cards 180 to 220px wide, `radius.12`, 14px apart, snapping to each card). Under each photo: a caption of two lines at most (`app-body`, `weight-600`) that links to the place's article, "Near {stop}", and a one-line credit (13px, `text-secondary`). When the card is a place, a white round plus sits over the photo's top corner (36px, dark glyph, `0 2px 8px rgb(0 0 0 / 0.25)`); added, it turns `savings` with a white tick. "Photos from Pexels" links to Pexels when stock photos show.
- **Recommended places.** Under the places, a strip of cards 250 to 280px wide (`surface-card`, `hairline`, `radius.12`): a 64px photo (radius 8), the name (two lines, linking to its article), "Near {stop}" and a round plus (36px, `primary` on `primary-tint`) that adds the place to the places to see and becomes a tick on `savings-tint`; a polite status line says so.
- **Stop thumbnails.** Each stop's number badge sits on a 56px photo of the place (`radius.12`): with a photo the badge moves to its top corner (22px, ringed in `surface-card`); without one it sits on `primary-tint`.
- **Photo credits.** The small photos' authors and licences fold into a "Photo credits" `<details>` under the places (13px, `text-secondary`).
- **Shared behaviour.** Every photo's room is tinted with the photo's own colour (`--photo-color`, else `track`), so nothing jumps when it arrives. The strips scroll sideways with a thin `hairline` scrollbar in both themes, not the system's white one. The cover (500ms) and the thumbnails (420ms) fade in; with reduced motion they just appear and the waiting banner stays still.

## Motion

- CSS transitions and keyframes for UI motion; GSAP, loaded on demand, only for the landing (the flights drawn over the world, the scroll effects, the anchors) and the confetti burst. Pip is drawn today by `open-bot-avatar` (`PipAvatar`, see [the Pip brief](pip-character.md#the-avatar-in-the-app-today)); Rive remains the plan for the commissioned poses.
- Timings and easings follow the handoff's "Interactions & motion" table.
- Every animation has a reduced-motion equivalent, triggered by **both** `prefers-reduced-motion` and the in-app Motion setting.
- In the app so far: a chevron turns in `duration.button` (120ms); the trip cover (500ms) and the stop thumbnails (420ms) fade in, and the cover's room pulses (1.6s) while it waits; Pip's window zooms out of its button in 260ms (`cubic-bezier(0.2, 0.9, 0.25, 1.05)`) and back in 180ms; a pin cluster lifts on hover (0.18s) and its click flies in (700ms). With reduced motion the fades and the pulse go, Pip's window just appears and goes, and the map jumps.

### Theme and motion: how they are initialised (#60)

- **The choice.** `theme` is `day`, `red-eye` or `system`; `motion` is `full` or `reduced`. A signed-in person's choice is stored with their settings (`user_preference`); the same values are kept in the `globetrot_theme` and `globetrot_motion` cookies on the device, which is all an anonymous visitor has. The stored choice wins over the cookie ([`chooseAppearance`](../../apps/web/lib/appearance.ts)); unknown values fall back to `system` and `full`.
- **No flash.** The root layout renders `<html data-theme data-theme-choice data-motion>` on the server. An explicit theme is therefore already right in the first HTML, with no script. For `system` the server cannot know the OS, so it renders `day` and a tiny script in `<head>` (`THEME_SCRIPT`) switches to `red-eye` before anything is painted and follows the OS if it changes. `<html>` has `suppressHydrationWarning` for that reason.
- **Resolution rules** (pure, in `@globetrot/domain`): `resolveTheme(choice, systemPrefersDark)` and `resolveMotion(choice, systemPrefersReduced)`: an explicit theme beats the OS; the OS asking for reduced motion **always** wins over `full`.
- **Reduced motion in CSS.** One rule in `apps/web/app/globals.css` removes animation and transition durations under both `@media (prefers-reduced-motion: reduce)` and `[data-motion='reduced']`. Because the media query applies whatever the setting says, the OS always wins.
- **The control** is the "Appearance" part of `/settings`: two segmented controls (radio groups, arrow keys). **Theme and motion apply the moment they are picked and save themselves**, without "Save" (the `saveAppearance` server action: the account, then the cookie), with a status line ("Theme saved"); if the save fails, `switchAppearance` puts the previous choice back on the page and in the control, so they never disagree. `applyTheme` sets both attributes on `<html>` and `ThemeSync` in the root layout draws the choice again after every update: the head script changes `data-theme` behind React's back for `system`, so without them picking Day on a dark device kept React's value and changed nothing until a reload.
- **The landing page and the account screens have one look in both themes**: the white palette written out in their CSS (the landing's light hero over `/world-halftone-sea.svg`; the account screens' light band over `/world-halftone-ink.svg` beside a white panel), so they read the same whatever the theme; axe runs them in both themes.

## Typography and fonts

The fonts are **Bricolage Grotesque** (200 to 800, variable with optical size: headings `h1` to `h3`, the big answer sentences and the destination band, through `primitive.font.display`), **Instrument Sans** (400 to 700: everything else, through `primitive.font.body`) and **JetBrains Mono** (400 to 600, codes, dates, coordinates and small labels). They replaced the handoff's Plus Jakarta Sans at the owner's request (November 2026), for a face with more character than the one most generated interfaces share. They are **self-hosted** under `apps/web/public/fonts/` as `woff2` subsets (latin and latin-ext; Bricolage also vietnamese) with their OFL licences next to them, and declared with `@font-face` and `font-display: swap` in `apps/web/app/globals.css`. Nothing is loaded from a font CDN (LGPD/GDPR and performance). The token `primitive.font` still names the stack with system fallbacks, so text stays readable while a font loads.

### The app scale (owner's feedback on #209, November 2026)

The trip overview, the money panel, the budget and Settings read as "gigantic" with the landing's scale (Bricolage at 800 on a 30 to 38px fluid title, most text at 700 to 800, 48px fields with 2px borders, ad hoc sizes down to 10px). They use eight `primitive.type.app-*` tokens instead, added next to the existing ones: `type.page`, `type.hero` and the rest keep their values, so the landing, auth and marketing screens do not change. No weight 800 and nothing under 11px (`type.status`) on these screens.

| Level | Before | After |
|---|---|---|
| Page title (trip name, budget, "Idioma e região") | `type.page` clamp(30px, 3.4vw, 38px) / 800 | `app-page` clamp(24px, 2vw, 28px) / `weight-bold` / `section-tracking` |
| Section title ("Dinheiro da viagem", "Lugares", the budget's lists, "Seus dados") | 22px / 800 | `app-section` 18px / `weight-bold` / `card-tracking` |
| Card title (chart titles, the overview's summary card) | 15 to 16px / 800 | `app-title` 15px / `weight-600`, body face |
| Uppercase label ("TOTAL DA VIAGEM", "PERSONALIZE SUA CONTA") | 11 to 11.5px / 700 | `type.status` 11px / `weight-600` / 0.07em |
| Form label | 14.4px / 750 | `app-label` 13px / `weight-600` |
| Body and control values | 14 to 16px | `app-body` 14px / `weight-regular` |
| Help and captions | 12 to 13.4px, 10px in the budget | `app-caption` 12px; 10px becomes 11px |
| Money figures | clamp(20px, 2.2vw, 26px) / 800 | `app-money` 22px / `weight-bold` (18px below 720px) |
| Money hero (budget total, answer sentence) | up to 40px / 800 | `app-money-hero` clamp(24px, 2.4vw, 30px) / `weight-bold` |

Settings fields are 44px (`component.hit-target`) with a 1px `input-border`; segmented controls are 32px (40px on a coarse pointer, #228) with labels at `weight-500` (the chosen one `weight-600`); spacing uses the space tokens; the help for Theme and for the weekly reminder is the control's `description`, under it and read with it.

## Surfaces that are light in both themes

Some surfaces are cream or white in the red-eye theme too (the account pages' paper, the board and landing cards, the trip cards, form fields). Inside them the themed text, error and focus tokens would turn light on light, so each such surface must override them with the `always-light` tokens (`--gt-semantic-color-always-light-text`, `-secondary`, `-tertiary`, and the day-theme danger and focus colours) or the `data-always-light` attribute. The axe check in both themes (`pnpm --filter @globetrot/web test:a11y`) fails on any miss.

## Responsive interaction models

| Size | Shell | Map interaction |
|---|---|---|
| Desktop ≥ 1100 | TopBar (60px). In the trip workspace: sidebar of the trip's sections, the page, the map on the right (sticky); the edge between the page and the map drags, and the drawer's arrow can leave the map alone | The workspace map looks and points (pins, routes, follows the day being read); a click into it hands it the wheel; "Expand map" opens the full map: click to pin, tools V/P, Esc, route panel on the right |
| Tablet 720–1099 | TopBar; the workspace's sidebar and page, a floating "Map" button | The full map, as on desktop |
| Phone < 720 | TopBar, the workspace's jump bar (a row of sections), a floating "Map" button, bottom bar (hidden on the map) | Fixed crosshair + "Pin here". Bottom sheet with peek/half/full detents |

Phones get equivalent essential capabilities through patterns that suit the device, not shrunken desktop components.

**The map's reading order** (November 2026): borders in two tiers (a country is a firm line on a halo of land; a state a thin dashed line from z4), the trip's countries outlined, and the route apart from both (thicker, cased, chevrons for direction, the way of travel in the line: flight dashed, walk dotted, boat long dash, with a mode-and-distance badge on each leg). A pin says it holds something (a count badge) and what a tap does (a hint on hover or focus); its card can be dragged by the title bar and expanded into a tall side panel, with Expand and Close as buttons so the keyboard never needs to drag. The map key is folded into a **Layers** button.

**Pins that would overlap fold into a cluster** (#228, `apps/web/app/app/board/pin-clusters.ts`, `.cluster*` in `world-map.module.css`): pins closer than 32px side by side or 44px one above the other become one 36px amber bubble with their count (ink border, 14px at 800), two discs peeking out behind so it reads as a stack, and a dark name label, "Kyoto +2", shown at every zoom; with the selected stop inside, the bubble turns red with a white count. A click zooms in just enough for the pins to part (never past z14, a 700ms flight); when zooming cannot part them (one spot, or already that close) they fan out round the point on dashed spokes and the bubble shrinks to a dot; a second click, a click beside them or any move of the map folds them back. The button names how many stops are there and which.

### The trip workspace (ADR-0035)

The trip lives in one place, the way a document does: `apps/web/app/app/(trip)/layout.tsx` wraps the trip's document (`/app/trip`), its budget and its checklists in `TripWorkspace`. The sidebar is the trip's table of contents, in a drawer (a `surface-card` panel beside the page): its edge drags between 200 and 360px (232 by default); the edge is a focusable separator, so the arrow keys (Shift for bigger steps), Home and End do the same, and the width and the folded state are remembered on the device. **One arrow** at the top of the drawer: below 1100px it folds the drawer to its 56px rail and opens it again ("Collapse panel" / "Open panel"); beside the map it shows the map alone ("Show only the map": the drawer goes to its rail, the page folds away and the map takes the rest) and brings both back; following a section, a day's link or a pin brings the page back too. The page scrolls in the middle; from 1100px the map stays on the right, sticky under the bar, and flies to the stop of the day whose heading is near the top. **The edge between the page and the map drags** (`map-split.tsx`, `.mapResizer`): a 14px grip inside the map's edge with a handle that always shows (an 8 × 40px `surface-card` pill with a `hairline` border) and a 2px `primary` line on hover, focus and while dragging. It is a separator too (the arrows move it 4%, Shift 12%; Home gives the map the most room, End the least; a double click resets it). The map takes 25 to 75% of the room (42% by default), each side keeps at least 320px, and the share is remembered on the device. The workspace map is cooperative (the wheel scrolls the page, Ctrl or ⌘ + wheel zooms) until **a click into the map hands it the wheel**: a 2px blue ring round the map and a short dark note at its foot ("Scroll to zoom · click outside the map to scroll the page"); a click outside or Escape gives it back. The document opens on the cover ([Photos on the trip page](#photos-on-the-trip-page-adr-0038)), then holds the "Explore" gallery, the budget total with a link to the budget, the places in order (each row is the target of its pin, with its photo, then the recommended places and the photo credits) and the itinerary (`DaysView` with `layout="stacked"`: "No day" first, then one section per day, headings one level down). The map in the workspace only looks and points; adding stops, nights and legs stays on the full map (`/app/board`, outside the workspace), opened by "Expand map". The map and MapLibre load only when the screen is wide enough to show them. Its type follows the app scale below.

### Money and charts (ADR-0036)

Money figures use the display face with tabular digits (`font-variant-numeric: tabular-nums`), under small uppercase labels (11px, 0.07em tracking). Charts follow shadcn's look on Recharts, drawn with tokens: the saved area in `savings` green with a soft gradient, the plan as a dashed `text` line, the goal as a dashed `cta` rule, a `hairline` grid, `text-secondary` axes and a card tooltip. Category bars are `text` (near-black). Status splits use the status tints with their glyph inside. Every chart has a caption, a one-line summary and a screen-reader table.

### The shell as built (design handoff v2, the TopBar)

`apps/web/app/app/_components/` holds the frame of every signed-in page: everything under `/app` and `/settings` renders inside `SignedInFrame`, which reads the person and their trips once and sends a visitor without a session to log in.

| Part | Desktop ≥ 720 | Phone < 720 |
|---|---|---|
| Logo | Coral ring + "globetrot" wordmark (the wordmark is hidden from 720 to 899px) | Same |
| Trip switcher | Pill with the trip's two-letter disc, its name (drawn from 1100px; always in the accessible name) and ⌄; the menu lists the trips with ✓ on the current one, then "Manage trips" | Same, without the name |
| Trip tools | Inside the trip workspace (`/app/trip`, `/app/budget`, `/app/lists`), its sidebar: five rows, Overview, Places, Itinerary, Budget, Checklist. Only Itinerary has children (a link into every day, "Mon 30/11", or "Day 1" without a start date): they fold behind a chevron button beside its link (`aria-expanded`), folded by default for every trip and remembered on the device (`globetrot.workspace.sections`); folded, the row names the day being read. "Expand map" sits in the drawer's footer (an action, not a section). The icon button at the top folds the whole drawer to the 56px rail ("Collapse panel" / "Open panel"); beside the map (from 1100px) it shows the map alone ("Show only the map"), folding the page too. Elsewhere, a segmented control in the bar: Trip · Map · Budget · Checklist; the active one filled with `primary` (near-black, white text) | In the workspace, a sticky jump bar (Overview · Itinerary · Budget · Checklist) and a floating "Map" button. On the full map, a second sticky row of four equal 44px pills |
| Areas | Discover (ready plans, and the community when it is on) on the right of the bar, with a 3px `primary` underline when it is the current area | Bottom bar (64px): Trip · Discover · Profile; the trip list, the passport and the plan are in the trip switcher and the avatar menu; hidden on the map so it does not clash with the route sheet |
| Avatar | The person's Pip; opens the account panel: name, Profile & My Pip, Plan & credits, Trips, Passport, Settings, Log out | Same |
| Pip (flag on) | A floating "Ask Pip" button in the corner that opens the mini chat (below); on the full map it steps aside and the route panel's "Ask Pip" opens the chat | The button shows Pip only, above the bottom bar |

- **Profile and My Pip** (`/app/profile`) is in the avatar menu and the phone's bottom bar. **Community** (`/app/community`) is behind `FEATURE_COMMUNITY`, off by default: with it on, Discover (`/app/discover`) leads to it; with it off its pages answer 404 and it leaves the navigation.
- **Pip is behind `FEATURE_PIP`** ([configuration](../engineering/configuration.md#web-appsweb)), off by default. With it off there is no entry point and `/app/pip` answers 404 (decided in `proxy.ts`, because inside the app the loading boundary has already sent a 200 by the time a page could call `notFound()`). With it on, `/app/pip` is Pip's full page (ask in your own words, review a change list, apply, undo), and the other signed-in screens get the mini chat (below); "Ask Pip" inside a tool opens the chat with an idea for that screen already in the box.
- **Placeholders are honest.** A section that is not built yet says so plainly (no fake data, no disabled controls) and links to Home. `app/app/loading.tsx` and `error.tsx` give every page a loading and an error state inside the shell.
- **The current page** carries `aria-current="page"` and a non-colour cue: a filled pill for the trip tools and the sidebar's sections, an underline for Discover, a bar above the label in the bottom bar.
- **Keyboard.** The skip link is the first Tab stop and moves focus to `<main id="main">`. Every control draws a 3px focus ring (`--gt-component-focus-width`) in `--gt-semantic-color-focus` (near-black in Day, `#F2F2F2` in Red-eye).
- **The account panel and the trip switcher** are disclosures, not ARIA menus: the account panel closes on Escape (focus returns to the button), on an outside click and when a link in it is followed; the trip switcher is a native `<details>` and each trip is a small form, so it works without a script.
- **Phone details.** Every link is at least 44px, the bottom bar respects the safe area, the content has room under it, and labels fit one line down to 320px wide.

### Pip's mini chat (#227)

`apps/web/app/app/_components/pip-dock.tsx` (styles in `pip-dock.module.css`), showing `PipView` in its `dock` variant (`apps/web/app/app/pip/pip-view.tsx`).

- **The button.** A `surface-card` pill in the bottom corner (48px high: Pip's 34px avatar and "Ask Pip", a `hairline` border, a soft shadow of its own) that lifts 2px on hover. On a phone it sits above the bottom bar and shows Pip only; the label stays in its name.
- **The window.** A non-modal dialog that opens in the bottom corner above the button, or on the left on the full map, clear of the route panel: 420 × 600px at most, radius 14, `surface-page` inside a `hairline` border, shadow `0 24px 60px -16px rgb(0 0 0 / 0.45)`. It opens with a short zoom out of Pip's button, like a Finder window (from 18% scale), and closes the same way; the focus moves into it, Escape closes it and the focus goes back to the button at once. On a phone it spans the width with 8px margins.
- **Move and resize.** The 28px title bar (a grip in `input-border` and a × button) moves the window by drag, or by the arrow keys in 24px steps (Shift + arrows resize); the corner resizes it (320 × 340px at least). The window stays 8px inside the screen, remembers its place and size on the device, and a double click on the title bar puts it back in its corner.
- **Inside.** A small header, the answer above and the box at the bottom, like a chat. The four suggestions fold into one compact menu ("Ideas…", 32px, radius 8) that writes the chosen one into the box; the buttons are compact (36px, no glow).

## Accessibility

- WCAG 2.2 AA in both themes. Hit targets ≥ 44px. 3px focus rings in `focus` (near-black in Day, `#F2F2F2` in Red-eye); the map board's dark panels use light blue (`#93C5FD`).
- Every drag has a keyboard path: the drawer's edge and the edge between the page and the map are focusable separators (arrows, Shift for bigger steps, Home, End); Pip's title bar moves the window with the arrows and resizes it with Shift + arrows.
- Pins are `<button>` elements with labels such as "Kyoto, stop 3".
- Pip status uses `aria-live="polite"`. Celebrations use `assertive`.
- Status is never colour-only. Mint is never used for text. White on stamp red only for bold text ≥ 17px.
- Test pt-BR text expansion in every component story.
