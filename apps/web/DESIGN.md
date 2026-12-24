# Design

<!-- design counterpart of PRODUCT.md; canonical: docs/design/design-system.md and the token sources -->

The web app's visual system in short, for agents building UI. [PRODUCT.md](PRODUCT.md) says who it is for and why. The canonical doc is [the design system](../../docs/design/design-system.md); every value here comes from the token sources or the CSS modules named. Where they and this file disagree, they win: fix this file.

## Token sources

- [`primitive.tokens.json`](../../packages/tokens/source/primitive.tokens.json): raw values (colours, type, space, radii, borders, shadows, sizes, durations).
- [`day.tokens.json`](../../packages/tokens/source/day.tokens.json) and [`red-eye.tokens.json`](../../packages/tokens/source/red-eye.tokens.json): the semantic and component aliases of each theme.
- `pnpm --filter @globetrot/tokens build` writes `packages/tokens/dist/tokens.css` (imported as `@globetrot/tokens/tokens.css`; names are `--gt-` plus the token path, such as `--gt-semantic-color-surface-card`) and the committed [`generated.ts`](../../packages/tokens/src/generated.ts). Declared contrast pairs: [`contrast.mjs`](../../packages/tokens/scripts/contrast.mjs).
- Components: [`packages/ui/src`](../../packages/ui/src) (styles in [`styles.css`](../../packages/ui/src/styles.css), Tailwind theme in [`tailwind.css`](../../packages/ui/src/tailwind.css)). Page basics, fonts and the reduced-motion rule: [`app/globals.css`](app/globals.css). Each screen's CSS module sits next to it.

## Theme and atmosphere

A personal travel universe, not a dashboard or a booking site: calm, flat and light, so the destination does the talking. In Day: a light grey page, white cards and drawer, 1px hairlines, near-black text and selection. Colour comes from three places only: the **photos** of the destination, the **map** (its blue sea and airmail routes) and **one coral action** per view. The headings have character (Bricolage Grotesque); the app screens stay small and quiet.

Two themes on `<html data-theme>`: **Day** (`day`) and **Red-eye** (`red-eye`), a neutral charcoal night with no navy. The default choice follows the device (`system`): the server renders Day, and a script in `<head>` switches to Red-eye before anything is painted when the device is dark. The map is always light and its panels always charcoal, whatever the theme. Where there is no photo, the brand's halftone world stands in (`/world-halftone-sea.svg` in blue, `/world-halftone-ink.svg` in grey).

## Colour roles

Semantic tokens, `--gt-semantic-color-<name>`. Build with these, not with primitives or hex.

| Role | Tokens | Day | Red-eye |
|---|---|---|---|
| Page | `surface-page` | `#F3F4F5` | `#121212` |
| Cards, drawer, menus | `surface-card` | `#FFFFFF` | `#1C1C1E` |
| Nested surfaces, fields | `surface-nested`, `input-surface` | `#FFFFFF` | `#2A2A2D` |
| Text: body, secondary, tertiary | `text`, `text-secondary`, `text-tertiary` | `#1C1C1E`, `#4F545A`, `#62676D` | `#F2F2F2`, `#C7C7CC`, `#A1A1A6` |
| Lines, dividers, thin scrollbars | `hairline` (also `outline`, `rule`) | `#E4E6E9` | `#3A3A3D` |
| Field borders, grips | `input-border` (also `rule-strong`) | `#CDD1D6` | `#A1A1A6` |
| Hover fill, a photo's empty room | `track` | `#F3F4F5` | `#121212` |
| Selected, current, links | `primary` on `on-primary` | `#1C1C1E` on `#FFFFFF` | `#F2F2F2` on `#111111` |
| Quiet fills | `primary-tint`, `primary-soft`, `primary-hover` | `#E9EAEC`, `#F3F4F5`, `#3A3A3C` | `#2A2A2D`, `#2A2A2D`, `#D9D9DC` |
| The one action | `cta` on `on-cta` | `#D63F24` on `#FFFFFF` | `#FF8A65` on `#111111` |
| Focus ring | `focus` | `#1C1C1E` | `#F2F2F2` |
| Saved, done | `savings`, `savings-tint`; small text `confirmed` | `#059669`, `#ECFDF5`; `#047857` | `#6EE7B7`, `#2A2A2D`; `#6EE7B7` |
| Costs, errors | `expense`, `expense-tint`; small text `danger` | `#DC2626`, `#FEF2F2`; `#B91C1C` | `#FCA5A5`, `#2A2A2D`; `#FCA5A5` |
| Estimates, warnings | `warning`, `warning-tint`; text `warning-ink` (`estimate`) | `#F59E0B`, `#FEF3C7`; `#92400E` | `#FCD34D`, `#2A2A2D`; `#FCD34D` |
| Map: sea and routes; land, sky | `sea`, `airmail`; `land`, `sky` | `#2563EB`; `#DBEAFE`, `#EFF6FF` | `#93C5FD`; `#1E3A8A`, `#2A2A2D` |
| Dark surfaces | `deep` | `#111111` | `#111111` |
| Light in both themes | `always-light-surface`, `always-light-text` (`-secondary`, `-tertiary`) | `#FFFFFF`, `#1C1C1E` (`#4F545A`, `#62676D`) | the same |

- The v1 role names (`marigold`, `thread`, `rail-*` and the like) remain as aliases so older screens keep working; new UI uses the roles above. Mint is a fill, never text.
- The map uses a navy route panel (`#13223c`) and white desktop search controls. Blue pins mark planned stops, coral marks the current selection, and green checks mark visits. Preserve the numbered route and the text list in both themes.
- Over photos the colours are fixed in both themes: a black shade (`rgb(0 0 0 / 0.32)`) at the cover's foot, credit pills on `rgb(0 0 0 / 0.5)`, a white round plus.

## Typography

| Family | Token | Weights | For |
|---|---|---|---|
| Bricolage Grotesque | `--gt-primitive-font-display` | 200 to 800, optical size auto | `h1` to `h3`, answer sentences, money figures |
| Instrument Sans | `--gt-primitive-font-body` | 400 to 700 | everything else (body line height 1.5) |
| JetBrains Mono | `--gt-primitive-font-mono` | 400 to 600 | codes, dates, coordinates, small labels |

Self-hosted `woff2` subsets under `apps/web/public/fonts/`, `font-display: swap`; never a font CDN.

**The app scale** (`--gt-primitive-type-…`), for the trip document, money, the budget and Settings (the trip hub's titles use it too): no weight 800 and nothing under 11px (still at 800 in code: the workspace's "Expand map" and "Map" buttons and the empty itinerary card).

| Level | Token | Size | Weight |
|---|---|---|---|
| Page title | `app-page` | clamp(24px, 2vw, 28px) | `weight-bold` (700), `section-tracking` (-0.02em) |
| Section title | `app-section` | 18px | 700, `card-tracking` (-0.012em) |
| Card title | `app-title` | 15px | `weight-600`, body face |
| Uppercase label | `status` | 11px | 600, 0.07em tracking |
| Form label | `app-label` | 13px | 600 |
| Body, control values | `app-body` | 14px | `weight-regular` (400) |
| Help, captions | `app-caption` | 12px | |
| Money | `app-money` | 22px (18px below 720px) | 700, tabular digits |
| Money hero | `app-money-hero` | clamp(24px, 2.4vw, 30px) | 700 |

The landing, auth and marketing screens keep the big scale (`type.hero` clamp(48px, 7.2vw, 88px), `type.page` clamp(30px, 3.4vw, 38px), `type.answer` clamp(30px, 3.6vw, 42px); `weight-black` 800). In the app, the pages not yet on the app scale still use larger titles at 800: `type.page` on the checklists, profile, plan, community and Pip, and their own clamps on the trip list, Today, the passport and Discover. The trip cover's name is clamp(1.75rem, 1.1rem + 2vw, 2.5rem).

## Components and patterns

Primitives come from [`@globetrot/ui`](../../packages/ui/src/index.ts) (React Aria Components styled with the tokens): Button, TextField, Checkbox, Switch, SelectField, Range, Banner, Modal, SegmentedControl, Toast and StatusMark.

- **Buttons.** Pills (`component.button-radius`, 99px), at least 44px (`component.hit-target`), 16px at 700. `primary` near-black; `ghost` on `surface-card` with an `input-border`; `cta` coral with `shadow.cta`, once per view; `thread` the red one (on `danger`); `danger` an outline; `quiet` text only. Small: radius 11; large: 54px, radius 16. Pending shows a spinner.
- **Fields.** 48px (`size.input`), radius 12 (`component.input-radius`), a 1px border; Settings fields are 44px with `input-border`. The label above; the description and the error below, read with the field.
- **Cards and lists.** `surface-card` on `surface-page`, a 1px `hairline`, no shadow. A list is one bordered block with thin dividers (radius 12), not a card per row. Stop numbers are 24px `primary` discs.
- **Current state.** Pair a blue wash with an icon, a stronger label and `aria-current` in trip navigation. Underline Discover and mark the active bottom link with a top rule. The app shell derives `--ocean` and `--wash` from the sea, text and card tokens. Use the shared `--lift` shadow for elevated cards.
- **Icons.** Lucide (`lucide-react`) at 20px, stroke 1.6; elsewhere small inline SVGs and characters.
- **Money and charts.** The display face with tabular digits under 11px uppercase labels; Recharts drawn with tokens (saved area `savings`, the plan a dashed `text` line, the goal a dashed `cta` rule, a `hairline` grid, category bars from the `--chart-1` to `--chart-6` palette). The savings chart has a one-line summary and a screen-reader table, the category chart a screen-reader table, the status split a visible list.
- **Trip cover** (`.hero` in `apps/web/app/app/(trip)/trip/trip.module.css`). A banner across the whole content column, flush with the top: it cancels the column's padding through `--content-pad-inline` and `--content-pad-top`. Height clamp(155px, 16vw, 222px), a soft shade at the photo's foot, the credit in a small pill at the top corner. The trip's name and dates stand on a card in front of it (`.heroCard`: `surface-card`, radius 16, 46rem at most, a soft shadow of its own), over the banner's foot by 64px (72px at 520px and below). Without a photo, the halftone world (`/world-halftone-sea.svg`) on a `primary-tint` to `surface-page` gradient; while photos load, the banner holds its room and pulses.
- **Photo strips.** "Explore {country}": 4:3 photos 180 to 220px wide (radius 12) in a sideways strip that snaps; a caption of two lines at most, linking to the place's article, "Near {stop}", a one-line credit, and a white round plus (36px) over the photo's corner. "Recommended places": cards 250 to 280px wide with a 64px photo, the name as a link, "Near {stop}" and a round plus on `primary-tint` that becomes a tick on `savings-tint`. Thin `hairline` scrollbars; each photo's room is tinted with its own colour (`--photo-color`).
- **Stop thumbnails.** The stop's number on a 56px photo of the place (radius 12), the badge moved to its corner; `primary-tint` when there is no photo. The small photos are credited in a folded "Photo credits" `<details>`.
- **Map pins and clusters** (`apps/web/app/app/board/world-map.module.css`). Blue teardrop pins with a white rim and a number; the button covers the whole 34 × 41px drawn pin, so its tap target is never under 24 × 24px free (WCAG 2.5.8), and the map fits the route clear of the toolbar and, on a phone, the zoom buttons. Pins that would overlap fold into a 36px bubble with their count, a stack of discs behind it and a "Name +n" label; a click zooms in (never past z14) or, when that cannot part them, fans them out round the point on dashed spokes.
- **Stamp celebration** (`apps/web/app/app/_components/stamp-celebration.tsx`: one host in the app shell for every screen; the lists keep their own queue). A modal dialog over whichever screen earned the stamp (lists, budget, itinerary, map, Pip, Today; a trip made from an example or a suggested plan on the map's first visit): the stamp drops in (it just appears with reduced motion), Pip, then Continue, Share my trip and See passport; several stamps queue one after another, and the focus goes back where it was when the last one closes. Each stamp's ring has its own ink colour, decoration only: its words say which stamp it is.
- **Connections between stops** (`apps/web/app/app/board/connections-panel.tsx`, [ADR-0041](../../docs/architecture/adr/0041-connections-between-pins.md)). On the map, under the route: a plan B is a violet dash and a free link an ink dotted line, both on a white casing, bowing away from the route's own arc (several between the same stops bow further), with a pill badge (the way of travel's icon and the label, or the kind) that hides inside a cluster like the leg badges. In the stop's panel each connection is a row in words: the kind as a small uppercase word with its dash drawn beside it (never the colour alone), "to {place}" or "from {place}", then Edit and Remove; the form stacks "Connect to", the kind as two radio cards with what each means, "How" and "Label", with a coral Save. Under the stops, the route lists every connection as a row that opens its first stop.
- **Workspace edges** (`apps/web/app/app/(trip)/_workspace/workspace.module.css`). The drawer's edge and the edge between the page and the map drag and are focusable separators; the map's edge has a handle that always shows (an 8 × 40px `surface-card` pill). A click into the map hands it the wheel (a 2px blue ring and a short note); from 1100px the drawer's one arrow shows the map alone.
- **The trip's trailer** (`apps/web/app/_trailer/`). A full-screen modal, like a story: progress segments, the brand, pause and close at the top; the sides of the screen go back and on (their arrows show on hover and focus). The map is a canvas; each stop's photo opens from its pin like a cabin window until it fills the screen. The words stand at the foot, white over a shade that keeps them readable, with the photo's credit always visible in the corner. A stop without a photo stays on the map.
- **Pip's mini chat** (`apps/web/app/app/_components/pip-dock.module.css`). A floating `surface-card` pill button; a small window (opening at 420 × 600px at most, radius 14) that zooms out of it like a Finder window, moves by its title bar (arrow keys too), resizes from its corner (Shift + arrows), remembers its place, and folds the suggestions into one compact menu.

## Layout

- **Shell.** A sticky TopBar, 60px, `surface-card` at 94% with a 10px blur and a `hairline` under it. On phones a bottom bar, 64px plus the safe area. Page padding: 16px 14px (88px at the bottom, clear of the bottom bar) below 720px; 24px 28px 48px from 720px.
- **The trip workspace** is full-bleed under the bar; each column brings its own padding:

| Width | Columns |
|---|---|
| < 720 | One column: a sticky jump bar of sections, the page and Map in the bottom bar |
| 720 to 1099 | The drawer (`--sidebar-width`: 232px, dragged between 200 and 360px, a 56px rail when folded) and the page |
| ≥ 1100 | The drawer, the page `minmax(320px, 58fr)` and the map `minmax(320px, 42fr)`, sticky under the bar at full height; the dragged edge moves the map's share between 25 and 75% |

- **The page.** `--content-pad-inline` 14px (28px from 720), `--content-pad-top` 0 (24px from 720). The trip's document is one column of 46rem at most, 26px between sections; full-bleed pieces (the cover) cancel the padding with those two variables.
- **Breakpoints.** 720 (phone and wider) and 1100 (the map beside the page); also 900 (the wordmark shows), 860 (the auth screens' two columns) and 520 (the cover card tightens).

## Elevation and radii

- **Flat by default.** Hairline borders and no shadow on cards: `shadow.small`, `shadow.button` and `shadow.postcard` are empty.
- **Overlays.** `shadow.modal`: `0 20px 50px -12px #11111159` (`shadow.sheet` has the same value), on menus, dialogs, sheets and the floating "Map" button. `shadow.cta`: `0 10px 24px -10px #D63F24`, on the coral action only.
- **What floats over photos and the map** casts its own soft shadow: the cover card (`0 22px 48px rgb(0 0 0 / 0.16), 0 4px 10px rgb(0 0 0 / 0.08)`), the white plus on a photo (`0 2px 8px rgb(0 0 0 / 0.25)`), Pip's window (`0 24px 60px -16px rgb(0 0 0 / 0.45)` with a 0.5px ring) and Pip's button.
- **Radii.** `component.button-radius` 99px (buttons, chips, segmented controls), `component.card-radius` 24, `component.modal-radius` 24, `component.sheet-radius` 22, `component.input-radius` 12. In the trip workspace: 12 for rows, lists, photos and small cards, 16 for the summary and cover cards, 14 for Pip's window, 8 for small photos; circles for badges and round buttons.

## Motion

- **Durations** (`--gt-primitive-duration-…`): `button` 120ms, `panel-min` to `panel-max` 350 to 400ms, `stamp` 500ms (`stamp-hold` 3400ms), `route-reveal` 600ms, `pin-enter` 700ms, `world-transition` 900ms, `route-loop` 1800ms, `pip-idle` 2800ms. Easing is chosen per component.
- **In use.** Chevrons turn in 120ms; the cover (500ms) and the stop thumbnails (420ms) fade in, ease-out; the cover's room pulses (1.6s) while photos load; Pip's window zooms out of its button in 260ms (`cubic-bezier(0.2, 0.9, 0.25, 1.05)`) and back in 180ms (`cubic-bezier(0.4, 0, 1, 1)`); a cluster lifts on hover (0.18s) and its click flies in 700ms.
- **How.** CSS transitions and keyframes. GSAP, loaded on demand, only on the landing (flights, scroll, anchors), in the onboarding and for the confetti.
- **Reduced motion.** `prefers-reduced-motion: reduce` or the person's setting (`data-motion="reduced"` on `<html>`) cuts every animation and transition (one rule in `apps/web/app/globals.css`; the OS always wins). Components drop their own animations too, and scripted motion checks both: Pip's window appears and goes at once, a cluster click jumps, the confetti and the landing's effects do not run.

## Do and don't

Do:

- Build from the semantic tokens and the app scale; declare a contrast pair in `contrast.mjs` for any new text and surface combination.
- Keep one coral action per view; everything else is near-black, white and grey.
- Give every control 44px (`component.hit-target`) and the 3px focus ring (`component.focus-width` in `focus`).
- Give every drag a keyboard path (a focusable separator: arrows, Shift for bigger steps, Home, End; a double click resets) and remember the result on the device.
- Credit every photo where it shows (or in "Photo credits"), tint its room with `--photo-color`, and keep the layout still while photos stream in.
- Check both themes; on a surface light in both, re-scope the text with the `always-light` tokens or `data-always-light`.
- Respect reduced motion in CSS and in scripts.

Don't:

- Use weight 800 or text under 11px on the app-scale screens; use mint as text; show status by colour alone.
- Add a second coral action, shadows on flat cards, blue for selection, or navy in Red-eye.
- Hard-code colours in component CSS, except where a surface is fixed in both themes (photo scrims and the white plus, the map board's palette, the landing and auth palettes).
- Load fonts from a CDN, or show a photo without its credit.
- Show demo content that is not labelled as an example.

## Responsive behaviour

- **Phone, below 720.** A four-column row below the header holds the trip tools. The workspace adds Map to the Trip, Discover and Profile bar. Pip occupies the end of that bar when enabled. On the full map the route sheet replaces the bar. The crosshair determines the saved location even after the sheet moves.
- **Tablet, 720 to 1099.** The drawer and the page; the "Map" button opens the full map; the drawer's arrow folds it to its 56px rail. On coarse pointers the sidebar's rows grow to 44px.
- **Desktop, 1100 and up.** The workspace's map beside the page (it and MapLibre load only at this width); the edge between them drags; the drawer's arrow shows the map alone. The trip switcher shows the trip's name.
- Each device gets the patterns that suit it, not shrunken desktop components.
