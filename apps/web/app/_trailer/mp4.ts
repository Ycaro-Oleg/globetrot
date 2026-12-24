/**
 * A small MP4 writer: one silent H.264 track, the index before the pictures so it plays while it loads. It is all
 * the trailer needs, so there is no library to download (ISO/IEC 14496-12 and 14496-15).
 */

export interface Sample {
  readonly data: Uint8Array<ArrayBuffer>;
  readonly key: boolean;
  /** Its place on the screen, when the encoder hands pictures over in another order. */
  readonly at: number;
}

export interface Track {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  /** The decoder's settings (`avcC`), as the browser's encoder describes them. */
  readonly description: Uint8Array;
  readonly samples: readonly Sample[];
}

/** Ticks of the clock per picture; the clock runs at `fps` times this. */
const TICKS = 1000;
/** Pictures per chunk: about a second, so players can jump without reading it all. */
const CHUNK = 30;

type Part = Uint8Array | readonly number[];

const u16 = (value: number) => [(value >>> 8) & 255, value & 255];
const u32 = (value: number) => [
  (value >>> 24) & 255,
  (value >>> 16) & 255,
  (value >>> 8) & 255,
  value & 255,
];
const text = (value: string) => [...value].map((letter) => letter.charCodeAt(0));
const zeros = (count: number) => new Array<number>(count).fill(0);

function box(type: string, ...parts: readonly Part[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 8);
  const bytes = new Uint8Array(size);
  bytes.set([...u32(size), ...text(type)]);
  let at = 8;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}
/** A box with a version (0) and flags. */
const full = (type: string, flags: number, ...parts: readonly Part[]) =>
  box(type, u32(flags), ...parts);

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

/** The parts of the file, in order: hand them to a `Blob` as they are, and nothing is copied. */
export function mp4({
  width,
  height,
  fps,
  description,
  samples,
}: Track): Uint8Array<ArrayBuffer>[] {
  const scale = fps * TICKS;
  const length = samples.length * TICKS;
  const chunks: number[] = [];
  let bytes = 0;
  samples.forEach((sample, index) => {
    if (index % CHUNK === 0) chunks.push(bytes);
    bytes += sample.data.length;
  });
  const rest = samples.length % CHUNK;
  const runs =
    rest === 0
      ? [[1, CHUNK]]
      : chunks.length === 1
        ? [[1, rest]]
        : [
            [1, CHUNK],
            [chunks.length, rest],
          ];
  const keys = samples.flatMap((sample, index) => (sample.key ? [index + 1] : []));

  const shuffled = samples.some((sample, index) => sample.at !== index);

  const avc1 = box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    zeros(4),
    u16(1),
    zeros(32),
    u16(24),
    u16(0xffff),
    box('avcC', description),
  );
  const moov = (offset: number) =>
    box(
      'moov',
      full(
        'mvhd',
        0,
        zeros(8),
        u32(scale),
        u32(length),
        u32(0x10000),
        u16(0x100),
        zeros(10),
        MATRIX,
        zeros(24),
        u32(2),
      ),
      box(
        'trak',
        full(
          'tkhd',
          3,
          zeros(8),
          u32(1),
          zeros(4),
          u32(length),
          zeros(16),
          MATRIX,
          u32(width * 0x10000),
          u32(height * 0x10000),
        ),
        box(
          'mdia',
          full('mdhd', 0, zeros(8), u32(scale), u32(length), u16(0x55c4), u16(0)),
          full('hdlr', 0, zeros(4), text('vide'), zeros(12), text('Trailer\0')),
          box(
            'minf',
            full('vmhd', 1, zeros(8)),
            box('dinf', full('dref', 0, u32(1), full('url ', 1))),
            box(
              'stbl',
              full('stsd', 0, u32(1), avc1),
              full('stts', 0, u32(1), u32(samples.length), u32(TICKS)),
              ...(shuffled
                ? [
                    // Version 1: a picture may show earlier than it is read.
                    full(
                      'ctts',
                      0x1000000,
                      u32(samples.length),
                      samples.flatMap((sample, index) => [
                        ...u32(1),
                        ...u32((sample.at - index) * TICKS),
                      ]),
                    ),
                  ]
                : []),
              full('stss', 0, u32(keys.length), keys.flatMap(u32)),
              full(
                'stsc',
                0,
                u32(runs.length),
                runs.flatMap(([first, count]) => [...u32(first!), ...u32(count!), ...u32(1)]),
              ),
              full(
                'stsz',
                0,
                u32(0),
                u32(samples.length),
                samples.flatMap((sample) => u32(sample.data.length)),
              ),
              full(
                'stco',
                0,
                u32(chunks.length),
                chunks.flatMap((chunk) => u32(offset + chunk)),
              ),
            ),
          ),
        ),
      ),
    );

  const ftyp = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'));
  // The index's size does not depend on the numbers in it, so a first pass tells where the pictures start.
  const start = ftyp.length + moov(0).length + 8;
  const head = new Uint8Array(start);
  head.set(ftyp);
  head.set(moov(start), ftyp.length);
  head.set([...u32(bytes + 8), ...text('mdat')], start - 8);
  return [head, ...samples.map((sample) => sample.data)];
}
