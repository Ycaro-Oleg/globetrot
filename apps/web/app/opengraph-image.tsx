import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getLocale } from 'next-intl/server';
import { SITE_NAME } from './site';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/jpeg';
export const alt = SITE_NAME;

/**
 * The card the landing shows on X and in chats: the brand and its headline over a halftone collage of the world.
 * Printed ahead of time, one per language, by `design/brand/share-card/build.mjs`: drawn here it would weigh over a
 * megabyte, and chat apps drop the picture of a heavy card.
 */
export default async function OpengraphImage() {
  const card = await readFile(join(process.cwd(), 'assets/og', `card-${await getLocale()}.jpg`));
  return new Response(new Uint8Array(card), { headers: { 'Content-Type': contentType } });
}
