# MVP release-candidate QA: performance and accessibility (M8)

Run on 2026-12-01 against `develop` after #269. It is the "accessibility and performance QA" exit criterion of M8 ([roadmap](../product/roadmap.md)). What stays with people (a real phone, a screen reader, the closed beta) is listed at the end.

## How performance is measured

`pnpm --filter @globetrot/web perf` (`apps/web/scripts/measure-performance.mjs`) drives the production build in Chromium through Playwright and the DevTools protocol, against the real API and PostgreSQL. Lighthouse is not a dependency, so the script uses Lighthouse's own throttling: a phone at 4x CPU on "slow 4G" (412 x 823) and a desktop (1350 x 940). Per page it reports the median of a few runs: largest contentful paint (LCP), cumulative layout shift (CLS), total blocking time (TBT), the longest main-thread task, bytes over the wire and the scripts' share. `PERF_DETAIL=1` also lists what shifted (the element, its top and its height before and after) and the biggest scripts. Requests that leave the machine (map tiles, photos) are refused, so the numbers are for the app's own code and need no keys. It is a lab tool, not a CI gate: timings move with the machine.

Targets: LCP under 2.5 s on the phone, CLS under 0.1.

## Results

Before, with every page measured (3 runs, median). After, for the pages that changed.

| Page | Profile | LCP before | LCP after | CLS before | CLS after |
|---|---|---|---|---|---|
| landing | phone | 1712 ms | not changed | 0.000 | not changed |
| landing pt-BR | phone | 2280 ms | not changed | 0.000 | not changed |
| signup | phone | **3024 ms** | **2312 ms** | 0.000 | 0.001 |
| itinerary (public) | phone | 2024 ms | not changed | 0.000 | not changed |
| trips | phone | 1592 ms | not changed | 0.000 | not changed |
| trip | phone | **3028 ms** | 3036 ms | 0.000 | 0.000 |
| trip | desktop | 452 ms | 440 ms | **0.126** | **0.000** |
| budget | phone | 1604 ms | 1596 ms | 0.000 | 0.000 |
| budget | desktop | 288 ms | 292 ms | **0.204** | **0.000** |
| board | phone | 1972 ms | 1996 ms | **0.314** | 0.314 (see below) |
| board | desktop | 296 ms | 296 ms | 0.035 | 0.035 |

Desktop LCP is under 0.5 s everywhere. Blocking time on the phone is 80 to 560 ms with the longest task at 130 to 320 ms (the scripts are 250 to 420 KB, split by route); it is the next thing to look at, not something fixed here.

## What was fixed

- **The trip's page and the budget shifted when the page loaded (desktop).** The workspace marked itself "map beside the page" only after the script had measured the window (`data-workspace-map` waited for `wide`), so the server's first paint had a document as wide as the whole window, and then it shrank to make room for the map. The hero card, the article and the budget's totals moved sideways and reflowed (CLS 0.126 and 0.204). The attribute now depends only on the trip, which the server knows, and every rule it drives sits in a `min-width: 1100px` query (the budget's and the lists' two rules were wrapped for this), so narrower screens are unchanged and the first paint already has the map's column.
- **The sign-up page's largest paint came late on a phone (LCP 3.0 s).** It is the halftone world behind the headline, a 123 KB SVG named by the stylesheet, so it was fetched only after the styles had arrived. The layout now preloads it, and the three halftone SVGs have the same one-day cache as the others in `public/` (`next.config.ts`): LCP 2.3 s.

## Left open

- **The map board on a phone shifts when the page loads (CLS 0.31).** The board decides "phone" in script (`view.phone`, 720 px), so the first paint is the desktop tree (the floating panel, the desktop toolbar, the zoom placed by the desktop's rules) and the phone's (the bottom sheet with its handle, the two-row toolbar, the zoom above the sheet) replaces it when the script runs, seconds later on a slow phone. Styles alone cannot fix it because the markup differs. Options: render the phone tree by default below 720 px with a media-query-driven structure, or reserve the stage and show a placeholder until the script has measured. A try with CSS only moved the number from 0.31 to 0.28 and was left out.
- **The trip's cover on a phone (LCP 3.0 s in this run).** With no cover photo (this run turns the photo providers off) the banner is the halftone world, a CSS background of 123 KB. In production the cover is a photo from Wikimedia or Pexels, whose speed is the provider's, and the banner holds its room while the photos load, so nothing moves. Worth measuring on the live site.
- **Blocking time on a phone** (see above) and **Lighthouse on the deployed site**: not measured here.

## Accessibility

No new automated check was needed: the browser check (`pnpm --filter @globetrot/web test:a11y`, in CI as "Accessibility (axe)") already runs axe (WCAG 2.1 A and AA, plus 2.2's target size on the map's pins, #206) on the account screens, the shell, the trip screens and the board, in both themes and both languages, at 320, 375, 390, 768, 1100 and 1440 pixels. It fails on a page that scrolls sideways and checks that the operating system's reduced-motion setting wins. The keyboard journeys of the trip workspace, the budget and the non-map path run in the end-to-end job (#197, #255). This pass found no accessibility failure.

Still needs a person: a screen reader on the shell, the trip workspace and the celebration dialogs; a real phone for touch, the on-screen keyboard and the map; the closed beta (M8).
