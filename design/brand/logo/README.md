# Globetrot logo

The brand mark is **"Pista"** (runway), chosen by the owner on 2026-12-21 to replace the globe with the airmail route: a G whose bar is a runway. The plane goes round the letter and climbs away, and its trail thins out behind it.

- **Colours:** blue `#1F4FE0` and coral `#FF5630`. On dark or on the blue tile the letter is white; the plane stays coral. Ink `#111111` for the name.
- **Construction:** the letter's outer edge is one true circle; only the inner edge moves in as the trail thins. **Centre the mark by that circle, never by the box around the letter and the plane**, or the G looks pushed down and to the left.
- **Three levels of detail:** every marking from about 48 px, fewer and heavier ones beside the name (28 to 40 px), none in the browser tab.
- **The name** is Bricolage Grotesque ExtraBold, converted to outlines so it renders the same without the font.

| File | Use |
|---|---|
| `globetrot-logo.svg` / `-dark.svg` | Horizontal lockup on light / dark backgrounds |
| `globetrot-logo-stacked.svg` | Stacked lockup |
| `globetrot-mark.svg` / `-dark.svg` | The mark alone, every marking |
| `globetrot-mark-small.svg` | The mark for small sizes |
| `globetrot-icon.svg` | The mark on its blue tile: app icons and profile pictures |
| `globetrot-wordmark.svg` | The name alone |
| `takeoff/` | The six versions the owner kept, each on light, on dark (`-dark`) and as a profile picture (`-profile`). `1-pista` is the logo; the other five are alternatives, not in use |
| `preview.png` | Everything side by side |
| `build.mjs` | Draws all of the above, `apps/web/app/brand-mark-svg.ts` and the mobile icons in `apps/mobile/assets`. Change the drawing here and run it again |

In the web app, `Logomark` shows the small mark in pages, and `BrandMark` / `BrandLockup` draw it in generated images. Whether a similar mark is already registered (INPI) has not been checked.
