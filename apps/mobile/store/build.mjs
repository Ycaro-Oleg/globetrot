// Draws the store's pictures: the 512 px icon, the feature graphic and the framed screenshots, in both languages.
//
//   node apps/mobile/store/build.mjs                          # icon and feature graphic
//   node apps/mobile/store/build.mjs --shots <dir> --locale pt-BR   # also the screenshots, from a CI journey's artifact
//
// <dir> is a `journey-*` artifact of .github/workflows/android.yml: real captures of the app, never mock-ups.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as brand from '../../web/app/brand-mark-svg.ts';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(resolve(here, '../../web/package.json'))('playwright');
const captions = JSON.parse(readFileSync(resolve(here, 'captions.json'), 'utf8'));
const { values: options } = parseArgs({
  options: { shots: { type: 'string' }, locale: { type: 'string', default: 'pt-BR' } },
});

const data = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`;
const font = data(
  resolve(
    here,
    '../node_modules/@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf',
  ),
  'font/ttf',
);
const mark = (letter, plane) => `<svg viewBox="${brand.BRAND_MARK_BOX}" class="mark">
  <path d="${brand.BRAND_LETTER_SMALL}" fill-rule="evenodd" fill="${letter}"/>
  <path d="${brand.BRAND_PLANE}" transform="${brand.BRAND_PLANE_PLACE}" fill="${plane}"/></svg>`;
const page = (css, body) => `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Bricolage; src: url(${font}); }
  * { margin: 0; box-sizing: border-box; }
  body { font-family: Bricolage; overflow: hidden; letter-spacing: -0.02em; }
  ${css}</style>${body}`;

const feature = (text) =>
  page(
    `body { width: 1024px; height: 500px; background: ${brand.BRAND_BLUE}; color: #fff; display: flex; align-items: center; gap: 56px; padding: 0 72px; }
     .mark { width: 300px; height: 300px; flex: none; }
     p { font-size: 32px; opacity: 0.9; margin-bottom: 14px; }
     h1 { font-size: 62px; line-height: 1.04; text-wrap: balance; }`,
    `${mark('#fff', brand.BRAND_CORAL)}<div><p>Globetrot</p><h1>${text}</h1></div>`,
  );

const GROUNDS = [
  [brand.BRAND_BLUE, '#fff'],
  ['#FFF1DC', '#17171A'],
  ['#CDEBC5', '#17171A'],
  ['#9BD4EE', '#17171A'],
  ['#FFF1DC', '#17171A'],
  [brand.BRAND_BLUE, '#fff'],
];
const framed = (caption, image, [ground, ink]) =>
  page(
    `body { width: 1080px; height: 1920px; background: ${ground}; color: ${ink}; }
     h1 { font-size: 92px; line-height: 1.02; padding: 92px 84px 0; height: 372px; text-wrap: balance; }
     img { display: block; width: 836px; margin: 0 auto; border-radius: 64px; border: 14px solid #17171A; }`,
    `<h1>${caption}</h1><img src="${image}">`,
  );

const browser = await chromium.launch({ headless: true });
async function draw(html, width, height, file) {
  const tab = await browser.newPage({ viewport: { width, height } });
  await tab.setContent(html);
  await tab.evaluate('document.fonts.ready');
  await tab.screenshot({ path: file });
  await tab.close();
  console.log(file);
}
try {
  await draw(
    page(
      'body { width: 512px; height: 512px; } img { width: 512px; }',
      `<img src="${data(resolve(here, '../assets/icon.png'), 'image/png')}">`,
    ),
    512,
    512,
    resolve(here, 'store-icon-512.png'),
  );
  for (const [locale, copy] of Object.entries(captions)) {
    await draw(feature(copy.feature), 1024, 500, resolve(here, `feature-graphic-${locale}.png`));
  }
  if (options.shots) {
    const out = resolve(here, 'screenshots', options.locale);
    mkdirSync(out, { recursive: true });
    // Maestro nests the captures by run and flow.
    const captures = readdirSync(options.shots, { recursive: true });
    for (const [index, { shot, caption }] of captions[options.locale].screens.entries()) {
      const capture = captures.find((path) => basename(path) === `${shot}.png`);
      if (!capture) throw new Error(`No ${shot}.png in ${options.shots}`);
      const source = resolve(options.shots, capture);
      const html = framed(caption, data(source, 'image/png'), GROUNDS[index % GROUNDS.length]);
      await draw(html, 1080, 1920, resolve(out, `${index + 1}.png`));
    }
  }
} finally {
  await browser.close();
}
