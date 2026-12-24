import { catalogs } from '@globetrot/i18n';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { buildScenes, setUpCamera, type TrailerStop } from './film';
import { sharper, videoName, videoTiming } from './video';
import { layOut, VIDEO_FRAMING, VIDEO_SCREEN, wrap } from './video-frame';
import { forPosting, wordsOf, type Trailer } from './words';

const stop = (name: string, latitude: number, longitude: number, places: string[] = []) =>
  ({ id: name, name, countryCode: 'IT', latitude, longitude, nights: 3, places }) as TrailerStop;
const stops = [
  stop('Rome', 41.9, 12.5, ['Colosseum', 'Trevi', 'Trastevere', 'Pantheon', 'Vatican']),
  stop('Venice', 45.4, 12.3),
];
/** Every letter is half as wide as the type is tall. */
const context = {
  font: '',
  measureText(this: { font: string }, text: string) {
    return { width: ([...text].length * Number(/(\d+)px/.exec(this.font)![1])) / 2 };
  },
} as unknown as CanvasRenderingContext2D;
const t = createTranslator({
  locale: 'en',
  messages: catalogs.en,
  namespace: 'trailer',
}) as unknown as Parameters<typeof wordsOf>[2];

describe('the trailer as a video', () => {
  it('plays at its own pace, and faster when it would pass a minute', () => {
    expect(videoTiming(30_000)).toEqual({ seconds: 32.6, speed: 1 });
    expect(videoTiming(70_000).seconds).toBeCloseTo(58);
    expect(videoTiming(200_000).speed).toBe(1.5);
  });

  it('names the file after the trip', () => {
    expect(videoName('Itália sem pressa!')).toBe('italia-sem-pressa-globetrot.mp4');
    expect(videoName('東京 2027')).toBe('東京-2027-globetrot.mp4');
    expect(videoName('  🏝️ ')).toBe('globetrot.mp4');
  });

  it('asks Wikimedia for a wider photo, and nobody else', () => {
    expect(sharper('https://thumb.wikimedia.org/a/thumb/x.jpg/1280px-x.jpg?utm=1')).toBe(
      'https://thumb.wikimedia.org/a/thumb/x.jpg/1920px-x.jpg?utm=1',
    );
    const pexels = 'https://images.pexels.com/photos/1/1280px-x.jpg';
    expect(sharper(pexels)).toBe(pexels);
  });

  it("never tells the exact dates or the savings, even on the owner's own trip", () => {
    const mine: Trailer = {
      title: 'Slow Italy',
      startDate: '2027-07-10',
      answer: { status: 'saving', readyMonth: '2027-04' },
      stops,
    };
    const said = buildScenes(stops).map((scene) => wordsOf(scene, forPosting(mine), t, 'en'));
    const text = JSON.stringify(said);
    expect(text).toContain('July 2027');
    expect(text).toContain('days 1 to 4');
    expect(text).not.toMatch(/Jul 1|April|to go/);
    expect(said.at(-1)!.title).toBe('Slow Italy');
  });

  it('breaks lines between words, and inside one only when it must', () => {
    const measure = (text: string) => [...text].length;
    expect(wrap('Slow Italy by train', 10, measure)).toEqual(['Slow Italy', 'by train']);
    expect(wrap('Llanfairpwllgwyngyll', 8, measure)).toEqual(['Llanfair', 'pwllgwyn', 'gyll']);
    expect(wrap('', 8, measure)).toEqual([]);
  });

  it('keeps every line inside the picture, under the brand, whatever the trip is called', () => {
    const title = 'A very long honeymoon through the whole of Italy, from Palermo to the Dolomites';
    const long = [
      stop('Llanfairpwllgwyngyllgogerychwyrndrobwll', 1, 1, [title, title, title, title, title]),
    ];
    for (const scene of buildScenes(long)) {
      const words = wordsOf(scene, { title, stops: long, startMonth: '2027-07' }, t, 'en');
      const block = layOut(context, words, scene.kind === 'finale' ? 'Plan yours at x.com' : null);
      expect(block.height).toBeLessThan(VIDEO_SCREEN.height - 146 - 130);
      for (const line of block.lines) {
        context.font = line.font;
        expect(line.x + context.measureText(line.text).width * 0.93).toBeLessThanOrEqual(343);
      }
    }
  });

  it('frames the route and the pin above the words', () => {
    const camera = setUpCamera(stops, VIDEO_SCREEN, VIDEO_FRAMING);
    const { overview } = camera;
    for (const point of camera.points) {
      const y = VIDEO_SCREEN.height / 2 + (point.y - overview.y) * overview.scale;
      expect(y).toBeGreaterThanOrEqual(VIDEO_FRAMING.room.top - 1);
      expect(y).toBeLessThanOrEqual(VIDEO_SCREEN.height - VIDEO_FRAMING.room.bottom + 1);
    }
    const view = camera.stops[0]!;
    const pin = VIDEO_SCREEN.height / 2 + (camera.points[0]!.y - view.y) * view.scale;
    expect(pin).toBeCloseTo(VIDEO_FRAMING.pin);
  });
});
