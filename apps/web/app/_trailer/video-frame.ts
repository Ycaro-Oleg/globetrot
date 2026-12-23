import { BRAND_CORAL, BRAND_LETTER_SMALL, BRAND_PLANE } from '../brand-mark-svg';
import {
  clamp01,
  easeOut,
  frameAt,
  namesAt,
  onArc,
  routeDone,
  WINDOW_CLOSE,
  type Camera,
  type Framing,
  type Scene,
  type Screen,
  type TrailerStop,
} from './film';
import { drawMap, type MapInk } from './trailer-map';
import type { Words } from './words';

/**
 * One picture of the trailer's video: what the player shows, all of it on one canvas and without its controls. The
 * words stand between the bands that Instagram, TikTok and WhatsApp cover with their own buttons.
 */

/** 9:16, in the same units as a phone's screen; the canvas has more pixels. */
export const VIDEO_SCREEN: Screen = { width: 390, height: 1920 / (1080 / 390) };
const SIDE = 24;
const TOP = 96;
/** Where the words end; the photo's credit goes under them. */
const FOOT = VIDEO_SCREEN.height - 146;
/** The pin stands above the middle, clear of the words. */
export const VIDEO_FRAMING: Framing = {
  room: { top: 160, right: 56, bottom: VIDEO_SCREEN.height - 268, left: 56 },
  pin: 236,
};

const DISPLAY = '"Bricolage Grotesque", sans-serif';
const BODY = '"Instrument Sans", sans-serif';
/** Every face the pictures use, to be loaded before the first one. */
export const VIDEO_FONTS = [
  `750 50px ${DISPLAY}`,
  `700 32px ${DISPLAY}`,
  `550 18px ${BODY}`,
  `650 15px ${BODY}`,
  `700 17px ${BODY}`,
  `400 16px ${BODY}`,
];

interface Line {
  readonly text: string;
  readonly font: string;
  readonly x: number;
  /** The baseline, from the top of the block. */
  readonly y: number;
  /** When it rises in, after the scene's words begin. */
  readonly delay: number;
  readonly look?: 'dot' | 'pill';
  readonly spacing?: number;
}
export interface Block {
  readonly lines: readonly Line[];
  readonly height: number;
}

/** Breaks a text into lines that fit; a word longer than the line (or a script without spaces) breaks anywhere. */
export function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (measure(longer) <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const letter of measure(word) <= width ? [word] : word) {
      if (line && measure(line + letter) > width) {
        lines.push(line);
        line = '';
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** One line that fits, cut with an ellipsis when it must. */
function cut(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  const letters = [...text];
  while (letters.length > 1 && measure(`${letters.join('')}…`) > width) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}

/** Sets the words of a scene in the video's column. `invite` closes the film: where to plan a trip like it. */
export function layOut(
  context: CanvasRenderingContext2D,
  words: Words,
  invite: string | null,
): Block {
  const width = VIDEO_SCREEN.width - 2 * SIDE;
  const measureIn = (font: string, spacing = 0) => {
    return (text: string) => {
      context.font = font;
      return context.measureText(text).width + spacing * [...text].length;
    };
  };
  const lines: Line[] = [];
  let y = 0;
  let part = 0;
  const DELAYS = [0, 60, 130, 200];
  const next = () => DELAYS[Math.min(part++, DELAYS.length - 1)]!;

  if (words.where) {
    const font = `550 17px ${BODY}`;
    const delay = next();
    for (const text of wrap(words.where, width, measureIn(font))) {
      lines.push({ text, font, x: 0, y: y + 17, delay });
      y += 23;
    }
    y += 6;
  }

  // The name is as big as three lines allow.
  let size = words.numbers.length > 0 ? 44 : 52;
  let title: string[] = [];
  for (; size >= 30; size -= 2) {
    const font = `750 ${size}px ${DISPLAY}`;
    title = wrap(words.title, width, measureIn(font, -0.035 * size));
    if (title.length <= (size > 40 ? 2 : 3)) break;
  }
  const delay = next();
  size = Math.max(30, size);
  for (const text of title.slice(0, 4)) {
    const font = `750 ${size}px ${DISPLAY}`;
    lines.push({ text, font, x: 0, y: y + size * 0.82, delay, spacing: -0.035 * size });
    y += size * 0.98;
  }

  if (words.lead) {
    const font = `550 18px ${BODY}`;
    const at = next();
    y += 10;
    for (const text of wrap(words.lead, width, measureIn(font))) {
      lines.push({ text, font, x: 0, y: y + 18, delay: at });
      y += 25;
    }
  }

  if (words.places.length > 0) {
    y += 8;
    const font = `400 16px ${BODY}`;
    words.places.forEach((place, index) => {
      const text = cut(place, width - 17, measureIn(font));
      lines.push({ text, font, x: 17, y: y + 16, delay: 420 + index * 80, look: 'dot' });
      y += 26;
    });
  }

  if (words.numbers.length > 0) {
    y += 12;
    const big = `700 32px ${DISPLAY}`;
    const small = `400 14px ${BODY}`;
    const at = next();
    let x = 0;
    for (const { label, value } of words.numbers) {
      const wide = Math.max(measureIn(big, -0.64)(value), measureIn(small)(label));
      if (x > 0 && x + wide > width) {
        x = 0;
        y += 66;
      }
      lines.push({ text: value, font: big, x, y: y + 30, delay: at, spacing: -0.64 });
      lines.push({ text: label, font: small, x, y: y + 52, delay: at });
      x += wide + 20;
    }
    y += 58;
  }

  if (invite) {
    y += 16;
    let font = `700 17px ${BODY}`;
    for (let small = 17; small > 12 && measureIn(font)(invite) > width - 40; small--)
      font = `700 ${small - 1}px ${BODY}`;
    lines.push({ text: invite, font, x: 20, y: y + 30, delay: 500, look: 'pill' });
    y += 48;
  }
  return { lines, height: y };
}

export interface VideoFilm {
  readonly density: number;
  readonly stops: readonly TrailerStop[];
  readonly scenes: readonly Scene[];
  readonly camera: Camera;
  readonly ink: MapInk;
  readonly land: Path2D | null;
  /** The words of each scene, set. */
  readonly blocks: readonly Block[];
  /** Per stop. */
  readonly photos: readonly (ImageBitmap | null)[];
  readonly credits: readonly (string | null)[];
  /** Per leg, the drawing of its vehicle; null flies the brand's plane. */
  readonly vehicles: readonly (CanvasImageSource | null)[];
  readonly name: string;
}

function drawBlock(
  context: CanvasRenderingContext2D,
  block: Block,
  since: number,
  opacity: number,
  accent: string,
) {
  const top = FOOT - block.height;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  for (const line of block.lines) {
    const risen = easeOut(clamp01((since - line.delay) / 620));
    if (risen <= 0) continue;
    context.globalAlpha = risen * opacity;
    context.font = line.font;
    context.letterSpacing = `${(line.spacing ?? 0).toFixed(2)}px`;
    const x = SIDE + line.x;
    const y = top + line.y + 18 * (1 - risen);
    if (line.look === 'pill') {
      context.fillStyle = '#fff';
      context.beginPath();
      context.roundRect(SIDE, y - 30, context.measureText(line.text).width + 40, 48, 24);
      context.fill();
      context.fillStyle = '#1c1c1e';
    } else {
      if (line.look === 'dot') {
        context.fillStyle = accent;
        context.beginPath();
        context.arc(SIDE + 3.5, y - 5.5, 3.5, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = '#fff';
    }
    context.fillText(line.text, x, y);
  }
  context.letterSpacing = '0px';
  context.globalAlpha = 1;
}

/** A shade that rises from the foot to just above the words, so they read over any land or photo. */
function drawShade(
  context: CanvasRenderingContext2D,
  block: Block,
  colour: (alpha: number) => string,
  strength: readonly [foot: number, words: number],
  /** How far above the words it fades out. */
  reach: number,
) {
  const { width, height } = VIDEO_SCREEN;
  const top = FOOT - block.height;
  const start = Math.max(0, top - reach);
  const shade = context.createLinearGradient(0, height, 0, start);
  const words = (height - top + 14) / (height - start);
  shade.addColorStop(0, colour(strength[0]));
  shade.addColorStop(Math.min(0.99, words), colour(strength[1]));
  shade.addColorStop(1, colour(0));
  context.fillStyle = shade;
  context.fillRect(0, start, width, height - start);
}

const black = (alpha: number) => `rgb(0 0 0 / ${alpha})`;
/** The sea is a plain `#rrggbb`: the shade needs it with an alpha, or it would fade through grey. */
const fade = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) || 0);
  return (alpha: number) => `rgb(${r} ${g} ${b} / ${alpha})`;
};

/** The logo and the name, always in the same corner. */
function drawBrand(context: CanvasRenderingContext2D, name: string) {
  const size = 30;
  context.save();
  context.translate(SIDE, TOP);
  context.scale(size / 500, size / 500);
  // BRAND_MARK_BOX and BRAND_PLANE_PLACE, as the canvas says them.
  context.translate(242, 294);
  context.fillStyle = '#fff';
  context.fill(new Path2D(BRAND_LETTER_SMALL), 'evenodd');
  context.translate(66, -200);
  context.rotate((54 * Math.PI) / 180);
  context.scale(1.6, 1.6);
  context.translate(-50, -94);
  context.fillStyle = BRAND_CORAL;
  context.fill(new Path2D(BRAND_PLANE));
  context.restore();
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#fff';
  context.font = `700 21px ${DISPLAY}`;
  context.letterSpacing = '-0.4px';
  context.fillText(name, SIDE + size + 9, TOP + 23);
  context.letterSpacing = '0px';
}

function drawCredit(context: CanvasRenderingContext2D, credit: string, opacity: number) {
  const font = `400 12px ${BODY}`;
  context.font = font;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  const text = cut(credit, VIDEO_SCREEN.width - 2 * SIDE - 20, (part) => {
    return context.measureText(part).width;
  });
  context.globalAlpha = opacity;
  context.fillStyle = black(0.55);
  context.beginPath();
  context.roundRect(SIDE, FOOT + 12, context.measureText(text).width + 20, 26, 13);
  context.fill();
  context.fillStyle = '#fff';
  context.fillText(text, SIDE + 10, FOOT + 29);
  context.globalAlpha = 1;
}

/** Draws the film at a moment. The same moment always gives the same picture. */
export function drawVideoFrame(context: CanvasRenderingContext2D, film: VideoFilm, time: number) {
  const { width, height } = VIDEO_SCREEN;
  const { camera, scenes, stops, ink, blocks, density } = film;
  const frame = frameAt(camera, scenes, time);
  const scene = scenes[frame.scene]!;
  const photo = frame.photo >= 0 ? (film.photos[frame.photo] ?? null) : null;
  const open = photo ? frame.window : 0;
  drawMap(
    context,
    VIDEO_SCREEN,
    density,
    { ...frame, window: open },
    {
      stops,
      points: camera.points,
      land: film.land,
      ink,
      font: BODY,
      names: namesAt(scene, time),
      done: routeDone(scene, time),
    },
  );

  // The words on screen: this scene's, or the last one's while its photo closes.
  const arrival = scene.start + scene.travel;
  const leaving = !frame.arrived && time - scene.start < WINDOW_CLOSE && frame.scene > 0;
  const speaking = frame.arrived ? frame.scene : leaving ? frame.scene - 1 : -1;
  const block = blocks[speaking];
  const opacity = leaving ? 1 - clamp01((time - scene.start) / 260) : 1;
  // The first picture is the video's cover, so its words are already there.
  const since = leaving || scene.kind === 'opening' ? 1e6 : time - arrival;

  if (block && !photo) {
    context.globalAlpha = leaving ? opacity : clamp01(since / 320);
    drawShade(context, block, fade(ink.sea), [1, 0.94], 56);
    context.globalAlpha = 1;
  }

  if (frame.leg !== null) {
    const at = onArc(camera.points[frame.flown]!, camera.points[frame.flown + 1]!, frame.leg);
    const lift = 1 + 0.35 * Math.sin(Math.PI * frame.leg);
    const vehicle = film.vehicles[frame.flown];
    context.save();
    context.translate(
      width / 2 + (at.x - frame.view.x) * frame.view.scale,
      height / 2 + (at.y - frame.view.y) * frame.view.scale,
    );
    context.scale(lift, lift);
    if (vehicle) {
      context.fillStyle = '#fff';
      context.beginPath();
      context.arc(0, 0, 23, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = ink.accent;
      context.beginPath();
      context.arc(0, 0, 20, 0, Math.PI * 2);
      context.fill();
      context.drawImage(vehicle, -11, -11, 22, 22);
    } else {
      context.rotate(at.heading);
      context.scale(0.46, 0.46);
      context.translate(-50, -56);
      const plane = new Path2D(BRAND_PLANE);
      context.lineJoin = 'round';
      context.lineWidth = 7;
      context.strokeStyle = '#fff';
      context.stroke(plane);
      context.fillStyle = BRAND_CORAL;
      context.fill(plane);
    }
    context.restore();
  }

  if (photo && open > 0) {
    // The cabin window opens from the pin until it is the whole picture.
    const pin = VIDEO_FRAMING.pin;
    const across = open;
    const up = open ** 0.82;
    const left = (width / 2) * (1 - across);
    const top = pin * (1 - up);
    const bottom = (height - pin) * (1 - up);
    const wide = width - 2 * left;
    const tall = height - top - bottom;
    context.save();
    context.beginPath();
    context.roundRect(left, top, wide, tall, (Math.min(wide, tall) / 2) * (1 - open ** 5));
    context.clip();
    const drift = frame.arrived ? clamp01((time - arrival) / Math.max(1, scene.hold)) : 1;
    const zoom = 1.1 - 0.07 * drift;
    const cover = Math.max(width / photo.width, height / photo.height) * zoom;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      photo,
      (width - photo.width * cover) / 2,
      (height - photo.height * cover) / 2,
      photo.width * cover,
      photo.height * cover,
    );
    const over = context.createLinearGradient(0, 0, 0, 190);
    over.addColorStop(0, black(0.55));
    over.addColorStop(0.5, black(0.4));
    over.addColorStop(1, black(0));
    context.fillStyle = over;
    context.fillRect(0, 0, width, 190);
    const words = block ?? blocks[frame.photo + 1];
    if (words) drawShade(context, words, black, [0.86, 0.64], 110);
    context.restore();
  }

  drawBrand(context, film.name);
  if (block) drawBlock(context, block, since, opacity, '#ff8a65');
  const credit = film.credits[frame.photo];
  if (photo && credit && open > 0.6) drawCredit(context, credit, clamp01((open - 0.6) / 0.3));
}
