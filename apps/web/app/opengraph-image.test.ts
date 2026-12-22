import { catalogs, SUPPORTED_LOCALES } from '@globetrot/i18n';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const og = resolve(import.meta.dirname, '../assets/og');
const cards = JSON.parse(readFileSync(resolve(og, 'cards.json'), 'utf8')) as Record<string, string>;

describe('the share card, printed ahead of time by design/brand/share-card/build.mjs', () => {
  it.each(SUPPORTED_LOCALES)('carries the current headline in %s', (locale) => {
    expect(cards[locale], 'run node design/brand/share-card/build.mjs').toBe(
      catalogs[locale].landing.heroTitle,
    );
  });

  it.each(SUPPORTED_LOCALES)('is light enough for chat apps in %s', (locale) => {
    expect(statSync(resolve(og, `card-${locale}.jpg`)).size).toBeLessThan(300 * 1024);
  });
});
