import type { PlacePhoto } from '../../lib/trips';
import { buildScenes, filmLength, setUpCamera, type TrailerStop } from './film';
import { mp4, type Sample } from './mp4';
import { loadLand, type MapInk } from './trailer-map';
import {
  drawVideoFrame,
  layOut,
  VIDEO_FONTS,
  VIDEO_FRAMING,
  VIDEO_SCREEN,
  type VideoFilm,
} from './video-frame';
import type { Words } from './words';

/**
 * The trailer as an MP4 file, made on the person's device: every picture is drawn and handed to the browser's own
 * H.264 encoder (WebCodecs). Nothing is uploaded, and there is no library to download.
 */

export const VIDEO_FPS = 30;
/** The last picture stays this long, enough to read it. */
const TAIL = 2600;
/** Stories cut a video at a minute: a long trip plays a little faster to fit, up to a point. */
const FITS = 58_000;
const FASTEST = 1.5;
/** 1080 × 1920, or 720 × 1280 on a device that encodes no more. */
const SIZES = [
  { width: 1080, height: 1920, bitrate: 6_000_000 },
  { width: 720, height: 1280, bitrate: 3_500_000 },
];
/** High, Main and Baseline, at level 4: what Instagram, WhatsApp and TikTok take. */
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];

/** How long the video is, and how much faster than the film it plays. */
export function videoTiming(film: number): { seconds: number; speed: number } {
  const whole = film + TAIL;
  const speed = Math.min(FASTEST, Math.max(1, whole / FITS));
  return { seconds: whole / speed / 1000, speed };
}

/** The best the browser can encode; null when it cannot make a video people could post. */
async function findEncoder(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  for (const size of SIZES) {
    for (const codec of CODECS) {
      const config: VideoEncoderConfig = {
        ...size,
        codec,
        framerate: VIDEO_FPS,
        avc: { format: 'avc' },
      };
      const answer = await VideoEncoder.isConfigSupported(config).catch(() => null);
      if (answer?.supported) return config;
    }
  }
  return null;
}

/** A wider copy of a Wikimedia photo, for a picture 1920 tall. */
export const sharper = (url: string) =>
  /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url)
    ? url.replace(/\/1280px-(?=[^/]*$)/, '/1920px-')
    : url;

/** The photo as the canvas may keep it (its source allows that); null leaves the stop on the map. */
async function loadPhoto(photo: PlacePhoto | null): Promise<ImageBitmap | null> {
  if (!photo) return null;
  for (const url of new Set([sharper(photo.url), photo.url])) {
    try {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = url;
      await image.decode();
      return await createImageBitmap(image);
    } catch {
      /* the next one, or none */
    }
  }
  return null;
}

/** An icon of the page as a picture the canvas can draw. */
async function loadIcon(icon: SVGElement | null): Promise<HTMLImageElement | null> {
  if (!icon) return null;
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(icon))}`;
  await image.decode().catch(() => undefined);
  return image.naturalWidth > 0 ? image : null;
}

/** Lets the page breathe between pictures. Unlike a timer, it is not slowed down in a hidden tab. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

export class NoEncoderError extends Error {}

export interface VideoOrder {
  /** Where the pictures are drawn; on the page, the person watches the video being made. */
  readonly canvas: HTMLCanvasElement;
  readonly stops: readonly TrailerStop[];
  /** The words of each scene, in order. */
  readonly words: readonly Words[];
  readonly invite: string;
  readonly name: string;
  /** Per stop, in order. */
  readonly photos: () => Promise<readonly (PlacePhoto | null)[]>;
  readonly credit: (photo: PlacePhoto) => string;
  readonly icons: readonly (SVGElement | null)[];
  readonly ink: MapInk;
  readonly signal: AbortSignal;
  /** From 0 to 1. */
  readonly onProgress: (share: number) => void;
}

/** Makes the video. Rejects with `NoEncoderError` where the browser cannot, and with the signal's reason. */
export async function makeVideo(order: VideoOrder): Promise<Blob> {
  const { canvas, stops, signal } = order;
  const config = await findEncoder();
  if (!config) throw new NoEncoderError();
  signal.throwIfAborted();

  const found = await order.photos();
  const [land, photos, vehicles] = await Promise.all([
    loadLand(),
    Promise.all(stops.map((_, index) => loadPhoto(found[index] ?? null))),
    Promise.all(order.icons.map(loadIcon)),
    ...VIDEO_FONTS.map((font) =>
      document.fonts.load(font, order.words.map(({ title }) => title).join('')).catch(() => []),
    ),
  ]);

  let encoder: VideoEncoder | null = null;
  try {
    signal.throwIfAborted();
    canvas.width = config.width;
    canvas.height = config.height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new NoEncoderError();
    const scenes = buildScenes(stops);
    const film: VideoFilm = {
      density: config.width / VIDEO_SCREEN.width,
      stops,
      scenes,
      camera: setUpCamera(stops, VIDEO_SCREEN, VIDEO_FRAMING),
      ink: order.ink,
      land,
      photos,
      credits: stops.map((_, index) => {
        const photo = found[index];
        return photo ? order.credit(photo) : null;
      }),
      vehicles,
      name: order.name,
      blocks: order.words.map((words, index) =>
        layOut(context, words, scenes[index]!.kind === 'finale' ? order.invite : null),
      ),
    };

    const samples: Sample[] = [];
    let description: Uint8Array | null = null;
    let failure: unknown = null;
    encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        const settings = metadata?.decoderConfig?.description;
        if (settings) {
          description = ArrayBuffer.isView(settings)
            ? new Uint8Array(settings.buffer, settings.byteOffset, settings.byteLength).slice()
            : new Uint8Array(settings).slice();
        }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        samples.push({
          data,
          key: chunk.type === 'key',
          at: Math.round((chunk.timestamp * VIDEO_FPS) / 1e6),
        });
      },
      error: (error) => {
        failure = error;
      },
    });
    encoder.configure(config);

    const { seconds, speed } = videoTiming(filmLength(scenes));
    const count = Math.round(seconds * VIDEO_FPS);
    for (let index = 0; index < count; index++) {
      drawVideoFrame(context, film, (index / VIDEO_FPS) * 1000 * speed);
      const picture = new VideoFrame(canvas, {
        timestamp: Math.round((index / VIDEO_FPS) * 1e6),
        duration: Math.round(1e6 / VIDEO_FPS),
      });
      encoder.encode(picture, { keyFrame: index % (VIDEO_FPS * 2) === 0 });
      picture.close();
      order.onProgress((index + 1) / count);
      // Never far ahead of the encoder: each waiting picture is 8 MB.
      do {
        await breathe();
        signal.throwIfAborted();
        if (failure) throw failure;
      } while (encoder.encodeQueueSize > 4);
    }
    await encoder.flush();
    signal.throwIfAborted();
    if (failure) throw failure;
    if (!description || samples.length !== count) throw new Error('The video came out incomplete');
    return new Blob(
      mp4({ width: config.width, height: config.height, fps: VIDEO_FPS, description, samples }),
      { type: 'video/mp4' },
    );
  } finally {
    if (encoder && encoder.state !== 'closed') encoder.close();
    for (const photo of photos) photo?.close();
  }
}

/** "Itália sem pressa" → `italia-sem-pressa-globetrot.mp4`. */
export function videoName(title: string): string {
  const plain = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${plain ? `${plain}-` : ''}globetrot.mp4`;
}
