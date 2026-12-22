#!/usr/bin/env node
/**
 * Prints the card a shared Globetrot link shows (X, WhatsApp, Facebook…), one per language:
 *
 *     node design/brand/share-card/build.mjs
 *
 * One collage in the brand's two inks, blue and coral: the landing's print of Rio with its plane and sun, Mount Fuji,
 * the Itsukushima torii and the Colosseum. The three photos are the app's own CC0 ones (credits:
 * docs/product/research/suggested-plans.md), cut out by hand below and turned into the same dots. Deterministic: run it
 * again and the same cards come out.
 *
 * The words are the landing's headline, from the catalogs: run this after changing `landing.heroTitle` or adding a
 * language (a test in `apps/web/app` fails until then). X writes the page's title over the bottom left corner, so no
 * words go there. JPEG, because WhatsApp drops the picture of a heavy card.
 *
 * Writes `apps/web/assets/og/card-{locale}.jpg` and `cards.json`, the headline each one carries.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const { chromium } = createRequire(resolve(root, 'apps/web/package.json'))('playwright');
const asset = (path) =>
  `data:image/webp;base64,${readFileSync(resolve(root, 'apps/web/public', path)).toString('base64')}`;

const BLUE = '#0b3bc4'; // the ink of the print of Rio
const CORAL = '#ff5033'; // and its sun
const SCALE = 2; // drawn at twice the size, then reduced, so the dots stay round
const CARD = { width: 1200, height: 630 };

// Outlines are in the pixels of the 960 x 640 photo; `at` and `scale` place that photo on the card. `lo` and `hi` are
// the brightness that prints solid and the one that prints nothing.
const LAYERS = [
  { name: 'rio' },
  {
    name: 'fuji',
    src: asset('imagery/destination-japan-960.webp'),
    ink: BLUE,
    at: [153, 142],
    scale: 0.765,
    lo: -0.35,
    hi: 1.14,
    gamma: 1.05,
    edge: 5,
    cut: [
      [
        [0, 282],
        [90, 286],
        [120, 272],
        [150, 250],
        [190, 222],
        [236, 200],
        [290, 202],
        [330, 228],
        [372, 250],
        [392, 300],
        [384, 380],
        [398, 450],
        [386, 540],
        [394, 640],
        [0, 640],
      ],
    ],
  },
  {
    name: 'colosseum',
    src: asset('imagery/destination-italy-960.webp'),
    ink: BLUE,
    at: [-20, 322],
    scale: 0.54,
    lo: 0.0,
    hi: 0.5,
    gamma: 1.75,
    edge: 6,
    cut: [
      [
        [0, 0],
        [150, 4],
        [240, 8],
        [274, 14],
        [278, 42],
        [368, 64],
        [374, 42],
        [440, 52],
        [500, 78],
        [545, 102],
        [572, 132],
        [570, 200],
        [576, 240],
        [580, 340],
        [582, 456],
        [610, 462],
        [650, 490],
        [676, 540],
        [690, 640],
        [0, 640],
      ],
    ],
  },
  {
    name: 'torii',
    src: asset('imagery/example-japan-960.webp'),
    ink: CORAL,
    shade: BLUE,
    at: [262, 292],
    scale: 0.56,
    lo: 0.12,
    hi: 0.78,
    gamma: 0.8,
    edge: 6,
    cut: [
      [
        [162, 58],
        [200, 78],
        [330, 98],
        [480, 104],
        [620, 104],
        [740, 92],
        [800, 72],
        [802, 84],
        [780, 122],
        [745, 128],
        [730, 166],
        [642, 166],
        [642, 190],
        [655, 202],
        [737, 205],
        [737, 236],
        [638, 238],
        [640, 278],
        [697, 280],
        [688, 300],
        [690, 480],
        [697, 523],
        [600, 523],
        [600, 480],
        [603, 318],
        [583, 304],
        [607, 298],
        [607, 238],
        [376, 236],
        [378, 276],
        [391, 280],
        [378, 298],
        [374, 310],
        [380, 527],
        [318, 525],
        [321, 480],
        [321, 318],
        [306, 305],
        [330, 298],
        [341, 276],
        [345, 236],
        [242, 232],
        [242, 198],
        [325, 200],
        [338, 190],
        [338, 164],
        [242, 158],
        [238, 132],
        [200, 126],
        [185, 90],
        [162, 70],
      ],
      [
        [384, 168],
        [466, 166],
        [470, 208],
        [376, 204],
      ],
      [
        [518, 166],
        [600, 166],
        [604, 206],
        [514, 212],
      ],
    ],
  },
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: CARD });
const png = await page.evaluate(
  async ({ layers, rio, card, k }) => {
    const load = async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img;
    };
    const canvas = (width, height) =>
      Object.assign(document.createElement('canvas'), { width, height });
    const W = card.width * k;
    const H = card.height * k;
    const sheet = canvas(W, H);
    const s = sheet.getContext('2d');
    s.fillStyle = '#ffffff';
    s.fillRect(0, 0, W, H);

    const outline = (ctx, layer) => {
      ctx.beginPath();
      for (const ring of layer.cut) {
        ring.forEach(([x, y], i) => {
          const at = [(layer.at[0] + x * layer.scale) * k, (layer.at[1] + y * layer.scale) * k];
          if (i) ctx.lineTo(...at);
          else ctx.moveTo(...at);
        });
        ctx.closePath();
      }
    };

    for (const layer of layers) {
      if (layer.name === 'rio') {
        // Its paper is white, so it is multiplied over what is behind it.
        s.globalCompositeOperation = 'multiply';
        s.drawImage(
          await load(rio.src),
          0,
          0,
          1402,
          1104,
          rio.at[0] * k,
          rio.at[1] * k,
          1402 * rio.scale * k,
          1104 * rio.scale * k,
        );
        s.globalCompositeOperation = 'source-over';
        continue;
      }
      const img = await load(layer.src);
      const tone = canvas(W, H);
      const t = tone.getContext('2d', { willReadFrequently: true });
      t.filter = 'blur(1.5px) contrast(1.15)';
      t.drawImage(
        img,
        layer.at[0] * k,
        layer.at[1] * k,
        960 * layer.scale * k,
        640 * layer.scale * k,
      );
      const pixels = t.getImageData(0, 0, W, H).data;

      // Cut out of white paper: a thin edge separates it from the print behind.
      outline(s, layer);
      s.fillStyle = '#ffffff';
      s.strokeStyle = '#ffffff';
      s.lineJoin = 'round';
      s.lineWidth = layer.edge * k;
      s.stroke();
      s.fill('evenodd');

      s.save();
      outline(s, layer);
      s.clip('evenodd');
      // A second pass prints the deepest shadows of a coral layer in blue, as two plates would.
      const plates = [{ ink: layer.ink, lo: layer.lo, hi: layer.hi, gamma: layer.gamma, turn: 45 }];
      if (layer.shade) plates.push({ ink: layer.shade, lo: 0.02, hi: 0.2, gamma: 1.3, turn: 15 });
      const pitch = 3.3 * k;
      const reach = Math.ceil(Math.hypot(W, H) / pitch);
      for (const plate of plates) {
        s.fillStyle = plate.ink;
        const [cos, sin] = [Math.cos, Math.sin].map((f) => f((plate.turn * Math.PI) / 180));
        for (let i = -reach; i <= reach; i++) {
          for (let j = -reach; j <= reach; j++) {
            const x = (i * cos - j * sin) * pitch + W / 2;
            const y = (i * sin + j * cos) * pitch + H / 2;
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            const at = (Math.floor(y) * W + Math.floor(x)) * 4;
            const light =
              (0.2126 * pixels[at] + 0.7152 * pixels[at + 1] + 0.0722 * pixels[at + 2]) / 255;
            const tint = 1 - Math.min(1, Math.max(0, (light - plate.lo) / (plate.hi - plate.lo)));
            const radius = pitch * 0.72 * Math.sqrt(tint ** plate.gamma);
            if (radius < 0.5) continue;
            s.beginPath();
            s.arc(x, y, radius, 0, Math.PI * 2);
            s.fill();
          }
        }
      }
      s.restore();
    }

    const out = canvas(card.width, card.height);
    const o = out.getContext('2d');
    o.imageSmoothingQuality = 'high';
    o.drawImage(sheet, 0, 0, card.width, card.height);
    // The print of Rio is on paper that is almost white: make it white, so its edge does not show.
    const print = o.getImageData(0, 0, card.width, card.height);
    for (let i = 0; i < print.data.length; i += 4) {
      if (Math.min(print.data[i], print.data[i + 1], print.data[i + 2]) > 240)
        print.data.fill(255, i, i + 3);
    }
    o.putImageData(print, 0, 0);
    return out.toDataURL('image/png').split(',')[1];
  },
  {
    layers: LAYERS,
    rio: { src: asset('rio-halftone.webp'), at: [380, -30], scale: 0.605 },
    card: CARD,
    k: SCALE,
  },
);

const og = resolve(root, 'apps/web/assets/og');
const catalogs = resolve(root, 'packages/i18n/messages');
const font = readFileSync(resolve(og, 'bricolage-grotesque-latin-800-normal.woff')).toString(
  'base64',
);
const mark = readFileSync(resolve(root, 'design/brand/logo/globetrot-mark.svg')).toString('base64');
const cards = {};
for (const file of readdirSync(catalogs).sort()) {
  const locale = file.replace('.json', '');
  const { heroTitle } = JSON.parse(readFileSync(resolve(catalogs, file), 'utf8')).landing;
  const [first, second] = heroTitle.replace('</accent>', '').split('<accent>');
  await page.setContent(`<!doctype html><style>
    @font-face { font-family: Bricolage; font-weight: 800; src: url(data:font/woff;base64,${font}) }
    body { margin: 0; width: ${CARD.width}px; height: ${CARD.height}px; box-sizing: border-box; padding: 44px 52px;
      background: url(data:image/png;base64,${png}); font: 800 62px/1.04 Bricolage; letter-spacing: -2px; color: #1c1c1e }
    header { display: flex; align-items: center; gap: 14px; font-size: 40px; letter-spacing: -1px; margin-bottom: 30px }
    header img { width: 54px } div + div { color: #d63f24 }
  </style><header><img src="data:image/svg+xml;base64,${mark}">Globetrot</header>
  <div>${first.trim()}</div><div>${second.trim()}</div>`);
  await page.evaluate(() => document.fonts.ready);
  const card = await page.screenshot({ type: 'jpeg', quality: 82 });
  writeFileSync(resolve(og, `card-${locale}.jpg`), card);
  cards[locale] = heroTitle;
  console.log(`card-${locale}.jpg ${Math.round(card.length / 1024)} KB`);
}
writeFileSync(resolve(og, 'cards.json'), `${JSON.stringify(cards, null, 2)}\n`);
await browser.close();
