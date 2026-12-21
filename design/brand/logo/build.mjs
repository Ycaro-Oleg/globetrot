#!/usr/bin/env node
/**
 * Draws Globetrot's logo and writes every file made from it:
 *
 *     node design/brand/logo/build.mjs
 *
 * The mark is "Pista" (runway): a G whose bar is a runway; the plane goes round it and climbs away, its trail thinning
 * out. The letter is built on one true circle, centre (0, 0) and radius 200. Its outer edge stays on that circle until
 * the trail lifts off, and only the inner edge moves in, so the G is round and can be centred by its circle.
 *
 * Writes the SVGs here, the five alternatives in `takeoff/`, the web app's `brand-mark-svg.ts` and the mobile icons.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const BLUE = '#1F4FE0';
const CORAL = '#FF5630';
const SUN = '#FFC22E';
const WHITE = '#FFFFFF';
const INK = '#111111';
const DARK = '#121212';

// ---------------------------------------------------------------------------------------------------- the drawing

const rad = Math.PI / 180;
const R = 200; // the letter's circle
const W = 96; // the trail's width along the bottom
const TIP = 24; // and where it leaves the circle for good
const LEAVE = 256; // degrees, clockwise from the bar, at which the trail lifts off
const BAR = 42; // half the runway's height
const TAIL = [66, -200, 54]; // the plane's tail and its heading

const n = (value) => String(+value.toFixed(1));
const xy = (point) => point.map(n).join(' ');
const polar = (r, d) => [r * Math.cos(d * rad), r * Math.sin(d * rad)];
const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
const width = (d, w0 = W, w1 = TIP) => w0 + (w1 - w0) * smooth((d - 100) / 185);

/** A smooth curve through `points` (Catmull-Rom as cubic Béziers), continuing from the first one. */
const through = (points) =>
  points
    .slice(1)
    .map((p, i) => {
      const [a, b, c] = [
        points[Math.max(0, i - 1)],
        points[i],
        points[Math.min(points.length - 1, i + 2)],
      ];
      const c1 = [0, 1].map((k) => b[k] + (p[k] - a[k]) / 6);
      const c2 = [0, 1].map((k) => p[k] - (c[k] - b[k]) / 6);
      return `C${xy(c1)} ${xy(c2)} ${xy(p)}`;
    })
    .join('');

/** Both edges of the trail from where it lifts off to the plane's tail. */
function liftOff(r = R, w0 = W, w1 = TIP, tail = TAIL) {
  const start = width(LEAVE, w0, w1);
  const d = LEAVE * rad;
  const [x3, y3, turn] = tail;
  const h = turn * rad;
  const p0 = polar(r - start / 2, LEAVE);
  const p3 = [x3, y3];
  const k = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) * 0.42;
  const p1 = [p0[0] - Math.sin(d) * k, p0[1] + Math.cos(d) * k];
  const p2 = [x3 - Math.sin(h) * k, y3 + Math.cos(h) * k];
  const outer = [];
  const inner = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const u = 1 - t;
    const q = [0, 1].map(
      (a) => u ** 3 * p0[a] + 3 * u * u * t * p1[a] + 3 * u * t * t * p2[a] + t ** 3 * p3[a],
    );
    const v = [0, 1].map(
      (a) => u * u * (p1[a] - p0[a]) + 2 * u * t * (p2[a] - p1[a]) + t * t * (p3[a] - p2[a]),
    );
    const half = (start + (w1 * 0.8 - start) * t) / 2 / Math.hypot(...v);
    outer.push([q[0] + v[1] * half, q[1] - v[0] * half]);
    inner.push([q[0] - v[1] * half, q[1] + v[0] * half]);
  }
  return { outer, inner };
}

/** The letter as one outline: runway, round the circle, up to the plane, and back along the inside. */
function letter() {
  const { outer, inner } = liftOff();
  const ring = [];
  for (let d = LEAVE; d > 100; d -= 12) ring.push(polar(R - width(d), d));
  ring.push(polar(R - W, 100));
  const under = [Math.sqrt((R - W) ** 2 - BAR ** 2), BAR];
  return (
    `M8 ${-BAR}H${R}V0A${R} ${R} 0 1 1 ${xy(outer[0])}${through(outer)}` +
    `L${xy(inner.at(-1))}${through([...inner.reverse().slice(0, -1), ...ring])}` +
    `A${R - W} ${R - W} 0 0 0 ${xy(under)}H8z`
  );
}
/** A stretch of the runway's centre line, as a hole in the letter; `half` is half its width for a trail `w` wide. */
function dash(from, to, half) {
  const edge = (side) =>
    [0, 0.5, 1]
      .map((t) => from + (to - from) * t)
      .map((d) => polar(R - width(d) / 2 + side * half(width(d)), d));
  return `M${edge(1).map(xy).join('L')}L${edge(-1).reverse().map(xy).join('L')}z`;
}
const dashes = [];
for (let d = 24; d < 250; d += 24) dashes.push(dash(d, d + 12, (w) => 2 + w / 16));
const keys = [0, 1, 2, 3].map((i) => `M20 ${n(-34 + i * 19.3)}h32v10h-32z`);

const PLAIN = letter();
const FULL = `${PLAIN}${keys.join('')}M74 -8H122V8H74z${dashes.join('')}`;
const heavy = (w) => w * 0.105;
const SMALL = `${PLAIN}M40 -10H112V10H40z${[
  [28, 54],
  [74, 100],
  [120, 146],
  [166, 190],
]
  .map(([a, b]) => dash(a, b, heavy))
  .join('')}`;

const PLANE =
  'M50 0c7 0 10 11 10 20v17l38 25v13L60 63l-1 19 13 10v9l-22-6-22 6v-9l13-10-1-19L2 75V62l38-25V20C40 11 43 0 50 0z';
/** The plane is placed by its tail, so it always sits at the end of the trail. */
const placed = ([x, y, turn], size = 1.6) =>
  `translate(${x} ${y}) rotate(${turn}) scale(${size}) translate(-50 -94)`;
const plane = (fill, at = TAIL, size = 1.6, more = '') =>
  `<path transform="${placed(at, size)}" fill="${fill}" d="${PLANE}"${more}/>`;
const glyph = (d, fill, planeFill) =>
  `<path fill="${fill}" fill-rule="evenodd" d="${d}"/>${plane(planeFill)}`;

// -------------------------------------------------------------------------------------------------- the five others

/** The letter in two overlapping parts, for the versions that cut or outline it. */
function parts({ from = 0, to = 1, r = R, w0 = W, w1 = TIP } = {}) {
  const lift = liftOff(r, w0, w1);
  const outer = [];
  const inner = [];
  for (let d = 0; d < LEAVE; d += 2) {
    outer.push(polar(r, d));
    inner.push(polar(r - width(d, w0, w1), d));
  }
  const all = [
    [...outer, ...lift.outer],
    [...inner, ...lift.inner],
  ].map((side) =>
    side.slice(Math.round(from * (side.length - 1)), Math.round(to * (side.length - 1)) + 1),
  );
  return `M${all[0].map(xy).join('L')}L${all[1].reverse().map(xy).join('L')}z`;
}
const runwayBar = `M8 ${-BAR}H${R}V1H${R - W}V${BAR}H8z`;
const threeTrails = () =>
  [0, 1, 2]
    .map((i) => {
      const [outer, inner] = [[], []];
      for (let d = 0; d <= 278; d += 2) {
        const k = width(d, 1, 0.36);
        outer.push(polar(R - i * 35 * k, d));
        inner.push(polar(R - i * 35 * k - 25 * k, d));
      }
      const [x, y] = [R - i * 35, -95 + i * 35];
      return `M${outer.map(xy).join('L')}L${inner.reverse().map(xy).join('L')}zM8 ${y}H${x}V1H${x - 25}V${y + 25}H8z`;
    })
    .join('');

const blue = { bg: BLUE, tile: [WHITE, CORAL], light: [BLUE, CORAL], dark: [WHITE, CORAL] };
const TAKEOFF = [
  { id: '1-pista', ...blue, draw: ([a, b]) => glyph(FULL, a, b) },
  {
    id: '2-uma-cor',
    bg: CORAL,
    tile: [WHITE, WHITE],
    light: [BLUE, BLUE],
    dark: [WHITE, WHITE],
    draw: ([a, b]) => glyph(PLAIN, a, b),
  },
  {
    id: '3-tres-rastros',
    ...blue,
    draw: ([a, b]) => `<path fill="${a}" d="${threeTrails()}"/>${plane(b, [44, -184, 60])}`,
  },
  {
    id: '4-veloz',
    ...blue,
    draw: ([a, b]) =>
      `<path fill="${a}" d="${parts({ to: 0.75 })}${parts({ from: 0.79, to: 0.88 })}${parts({ from: 0.91, to: 0.96 })}${runwayBar}"/>${plane(b)}`,
  },
  {
    id: '5-por-do-sol',
    bg: INK,
    tile: [CORAL, WHITE, SUN],
    light: [BLUE, CORAL, CORAL],
    dark: [CORAL, WHITE, SUN],
    draw: ([a, b, a2]) =>
      `<defs><linearGradient id="sunset" gradientUnits="userSpaceOnUse" x1="150" y1="150" x2="-90" y2="-190"><stop offset=".1" stop-color="${a}"/><stop offset="1" stop-color="${a2}"/></linearGradient></defs>${glyph(PLAIN, 'url(#sunset)', b)}`,
  },
  {
    id: '6-redonda',
    ...blue, // drawn thinner, then a round outline brings it back to the circle
    draw: ([a, b]) =>
      `<path fill="${a}" stroke="${a}" stroke-width="36" stroke-linejoin="round" d="${parts({ r: R - 18, w0: W - 30, w1: 4 })}M26 -24H182V1H122V24H26z"/>${plane(b, [62, -196, 54], 1.55, ` stroke="${b}" stroke-width="9" stroke-linejoin="round"`)}`,
  },
];

// ----------------------------------------------------------------------------------------------------------- files

const MARK_BOX = '-242 -294 500 500'; // the letter and the plane, square
const TILE_BOX = [-362, -388, 724]; // a picture: the letter on the vertical axis, a touch low to balance the plane
const svg = (box, body, more = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"${more}>${body}</svg>`;
const named = ' role="img" aria-label="Globetrot"';
const tile = (body, bg) =>
  svg(
    TILE_BOX.concat(TILE_BOX[2]).join(' '),
    `<rect x="-362" y="-388" width="724" height="724" fill="${bg}"/>${body}`,
    named,
  );
const save = (path, content) => writeFileSync(resolve(here, path), `${content}\n`);

mkdirSync(resolve(here, 'takeoff'), { recursive: true });
for (const o of TAKEOFF) {
  save(`takeoff/${o.id}.svg`, svg(MARK_BOX, o.draw(o.light), named));
  save(`takeoff/${o.id}-dark.svg`, svg(MARK_BOX, o.draw(o.dark), named));
  save(`takeoff/${o.id}-profile.svg`, tile(o.draw(o.tile), o.bg));
}

const NAME = readFileSync(resolve(here, 'globetrot-wordmark.svg'), 'utf8').match(
  / d="(M301 14[^"]+)"/,
)[1];
const name = (fill, x, y, scale) =>
  `<path transform="translate(${x} ${y}) scale(${scale})" fill="${fill}" d="${NAME}"/>`;
save('globetrot-wordmark.svg', svg('0 -680 4126 700', `<path fill="${INK}" d="${NAME}"/>`, named));
save('globetrot-mark.svg', svg(MARK_BOX, glyph(FULL, BLUE, CORAL), named));
save('globetrot-mark-dark.svg', svg(MARK_BOX, glyph(FULL, WHITE, CORAL), named));
save('globetrot-mark-small.svg', svg(MARK_BOX, glyph(SMALL, BLUE, CORAL), named));
save('globetrot-icon.svg', tile(glyph(FULL, WHITE, CORAL), BLUE));
const lockup = '-242 -294 1990 500';
save(
  'globetrot-logo.svg',
  svg(lockup, glyph(FULL, BLUE, CORAL) + name(INK, 320, 140, 0.34), named),
);
save(
  'globetrot-logo-dark.svg',
  svg(lockup, glyph(FULL, WHITE, CORAL) + name(WHITE, 320, 140, 0.34), named),
);
save(
  'globetrot-logo-stacked.svg',
  svg('-520 -300 1040 780', glyph(FULL, BLUE, CORAL) + name(INK, -495, 440, 0.24), named),
);

const web = resolve(root, 'apps/web/app/brand-mark-svg.ts');
writeFileSync(
  web,
  `/**
 * Globetrot's mark: a G whose bar is a runway, and the plane that goes round it and climbs away. Generated by
 * \`design/brand/logo/build.mjs\`: change the drawing there and run it again.
 */
export const BRAND_BLUE = '${BLUE}';
export const BRAND_CORAL = '${CORAL}';

/** The letter with every runway marking (from about 48 px). Fill it with the even-odd rule: the markings are holes. */
export const BRAND_LETTER = '${FULL}';
/** Fewer, heavier markings, for the 28 to 40 px mark beside the name. */
export const BRAND_LETTER_SMALL = '${SMALL}';
/** No markings, for the browser tab. */
export const BRAND_LETTER_PLAIN = '${PLAIN}';
export const BRAND_PLANE = '${PLANE}';
export const BRAND_PLANE_PLACE = '${placed(TAIL)}';

/** The letter and the plane, square. */
export const BRAND_MARK_BOX = '${MARK_BOX}';
/** The same inside a picture (app icons): the letter on the vertical axis, with air around it. */
export const BRAND_PICTURE_BOX = '${TILE_BOX.concat(TILE_BOX[2]).join(' ')}';

/** The mark as a data URI, for \`ImageResponse\`. */
export function brandMarkSrc({
  letter = BRAND_LETTER,
  colour = BRAND_BLUE,
  box = BRAND_MARK_BOX,
}: { letter?: string; colour?: string; box?: string } = {}): string {
  const svg = \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="\${box}"><path fill="\${colour}" fill-rule="evenodd" d="\${letter}"/><path fill="\${BRAND_CORAL}" transform="\${BRAND_PLANE_PLACE}" d="\${BRAND_PLANE}"/></svg>\`;
  return \`data:image/svg+xml,\${encodeURIComponent(svg)}\`;
}
`,
);
execFileSync('pnpm', ['exec', 'prettier', '--write', web], { cwd: root, stdio: 'ignore' });

// The pictures: the preview and the mobile app's icons.
const { chromium } = createRequire(resolve(root, 'apps/web/package.json'))('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
async function picture(path, size, body, { bg = '', share = 1, height = size } = {}) {
  await page.setViewportSize({ width: size, height });
  await page.setContent(
    `<style>*{margin:0}body{height:100vh;display:grid;place-items:center;background:${bg || 'transparent'}}svg{display:block;width:${size * share}px}</style>${body}`,
  );
  await page.screenshot({ path, omitBackground: !bg });
}
const mobile = (file) => resolve(root, 'apps/mobile/assets', file);
const picBox = TILE_BOX.concat(TILE_BOX[2]).join(' ');
const mono = `<path fill="${WHITE}" fill-rule="evenodd" d="${FULL}"/>${plane(WHITE)}`;
await picture(mobile('icon.png'), 1024, svg(picBox, glyph(FULL, WHITE, CORAL)), { bg: BLUE });
// Android crops the outer third of an adaptive icon.
await picture(mobile('adaptive-icon.png'), 1024, svg(picBox, glyph(FULL, WHITE, CORAL)), {
  share: 0.68,
});
await picture(mobile('adaptive-icon-monochrome.png'), 1024, svg(picBox, mono), { share: 0.68 });
await picture(mobile('splash-icon.png'), 400, svg(MARK_BOX, glyph(FULL, BLUE, CORAL)));
await picture(mobile('splash-icon-dark.png'), 400, svg(MARK_BOX, glyph(FULL, WHITE, CORAL)));
await picture(mobile('favicon.png'), 48, svg(MARK_BOX, glyph(PLAIN, BLUE, CORAL)));

const read = (file) => readFileSync(resolve(here, file), 'utf8');
const cell = (file, style = '') =>
  `<figure style="${style}">${read(file)}<figcaption>${file}</figcaption></figure>`;
await page.setViewportSize({ width: 1200, height: 800 });
await page.setContent(
  `<style>*{margin:0;box-sizing:border-box}body{display:grid;grid-template-columns:repeat(6,1fr);gap:16px;padding:16px;font:14px sans-serif;background:#f3f4f6}figure{background:#fff;padding:28px;display:grid;gap:18px;place-items:center;grid-column:span 2}svg{height:150px;max-width:100%}.w{grid-column:span 3}</style>` +
    cell('globetrot-logo.svg', 'grid-column:span 3') +
    cell('globetrot-logo-dark.svg', `grid-column:span 3;background:${DARK};color:#fff`) +
    cell('globetrot-logo-stacked.svg') +
    cell('globetrot-mark.svg') +
    cell('globetrot-mark-dark.svg', `background:${DARK};color:#fff`) +
    cell('globetrot-mark-small.svg') +
    cell('globetrot-icon.svg') +
    cell('globetrot-wordmark.svg') +
    TAKEOFF.map((o) => cell(`takeoff/${o.id}-profile.svg`)).join(''),
);
await page.screenshot({ path: resolve(here, 'preview.png'), fullPage: true });
await browser.close();
console.log('Logo written: design/brand/logo, apps/web/app/brand-mark-svg.ts, apps/mobile/assets');
