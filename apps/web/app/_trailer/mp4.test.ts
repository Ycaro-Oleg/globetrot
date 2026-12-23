import { describe, expect, it } from 'vitest';
import { mp4 } from './mp4';

const samples = Array.from({ length: 65 }, (_, index) => ({
  data: new Uint8Array(10 + index).fill(index),
  key: index % 60 === 0,
  at: index,
}));
const file = async (count = samples.length) =>
  new Uint8Array(
    await new Blob(
      mp4({
        width: 1080,
        height: 1920,
        fps: 30,
        description: new Uint8Array([1, 100, 0, 40]),
        samples: samples.slice(0, count),
      }),
    ).arrayBuffer(),
  );

const INSIDE = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);
/** Every box of the file, by name: where its content starts and ends. */
function boxes(
  bytes: Uint8Array,
  from = 0,
  to = bytes.length,
  found = new Map<string, DataView>(),
) {
  const view = new DataView(bytes.buffer);
  let at = from;
  while (at < to) {
    const size = view.getUint32(at);
    const name = String.fromCharCode(...bytes.slice(at + 4, at + 8));
    expect(size).toBeGreaterThanOrEqual(8);
    found.set(name, new DataView(bytes.buffer, at + 8, size - 8));
    if (INSIDE.has(name)) boxes(bytes, at + 8, at + size, found);
    at += size;
  }
  expect(at).toBe(to);
  return found;
}

describe('the MP4 writer', () => {
  it('writes boxes that fit each other exactly, the index first', async () => {
    const found = boxes(await file());
    expect([...found.keys()].filter((name) => ['ftyp', 'moov', 'mdat'].includes(name))).toEqual([
      'ftyp',
      'moov',
      'mdat',
    ]);
    const header = found.get('mvhd')!;
    expect(header.getUint32(16) / header.getUint32(12)).toBeCloseTo(65 / 30);
    expect(found.get('mdat')!.byteLength).toBe(
      samples.reduce((sum, { data }) => sum + data.length, 0),
    );
  });

  it('points every chunk at its first picture', async () => {
    const bytes = await file();
    const offsets = boxes(bytes).get('stco')!;
    expect(offsets.getUint32(4)).toBe(3);
    expect([0, 1, 2].map((chunk) => bytes[offsets.getUint32(8 + chunk * 4)])).toEqual([0, 30, 60]);
  });

  it('says which pictures stand on their own, and how many each chunk has', async () => {
    const found = boxes(await file());
    const keys = found.get('stss')!;
    expect([keys.getUint32(4), keys.getUint32(8), keys.getUint32(12)]).toEqual([2, 1, 61]);
    const runs = found.get('stsc')!;
    expect([4, 8, 12, 20, 24].map((at) => runs.getUint32(at))).toEqual([2, 1, 30, 3, 5]);
  });

  it('says when each picture shows only if they come out of order', async () => {
    expect(boxes(await file()).has('ctts')).toBe(false);
    const swapped = [0, 2, 1].map((at) => ({ ...samples[0]!, at }));
    const parts = mp4({
      width: 720,
      height: 1280,
      fps: 30,
      description: new Uint8Array(4),
      samples: swapped,
    });
    const times = boxes(new Uint8Array(await new Blob(parts).arrayBuffer())).get('ctts')!;
    expect([12, 20, 28].map((at) => times.getInt32(at))).toEqual([0, 1000, -1000]);
  });

  it.each([
    [30, [1, 1, 30]],
    [7, [1, 1, 7]],
  ])('groups %i pictures in one run', async (count, expected) => {
    const runs = boxes(await file(count)).get('stsc')!;
    expect([4, 8, 12].map((at) => runs.getUint32(at))).toEqual(expected);
  });
});
