import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DESTINATION_IMAGES, IMAGE_WIDTHS, imageSrc } from '@globetrot/domain';
import { catalogs } from '@globetrot/i18n';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { creditValues, DestinationPhoto } from './destination-photo';

const publicDir = fileURLToPath(new URL('../../public', import.meta.url));

describe('destination photos (#198)', () => {
  it('ship as the app’s own small WebP copies at every width', () => {
    for (const image of DESTINATION_IMAGES) {
      for (const width of IMAGE_WIDTHS) {
        const file = publicDir + imageSrc(image, width);
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size, file).toBeLessThan(150_000);
      }
    }
  });

  it('describe the place in both languages', () => {
    for (const locale of ['en', 'pt-BR'] as const) {
      const alt = (catalogs[locale] as { imagery: { alt: Record<string, string> } }).imagery.alt;
      for (const image of DESTINATION_IMAGES) expect(alt[image.id], image.id).toBeTruthy();
    }
  });

  it('render in a fixed box from this site, lazy unless they lead the page', () => {
    const image = DESTINATION_IMAGES[0]!;
    const lazy = renderToStaticMarkup(
      <DestinationPhoto image={image} alt="A place" sizes="100vw" />,
    );
    expect(lazy).toContain('width="960"');
    expect(lazy).toContain('height="640"');
    expect(lazy).toContain('loading="lazy"');
    expect(lazy.toLowerCase()).toContain(
      `srcset="/imagery/${image.id}-480.webp 480w, /imagery/${image.id}-960.webp 960w"`,
    );
    expect(lazy).not.toMatch(/wikimedia/);
    const lead = renderToStaticMarkup(
      <DestinationPhoto image={image} alt="A place" sizes="100vw" priority />,
    );
    expect(lead).toContain('loading="eager"');
  });

  it('credit the author with a link to the original and the licence with a link to its text', () => {
    const image = DESTINATION_IMAGES.find((candidate) => candidate.creditRequired)!;
    const values = creditValues(image);
    const html = renderToStaticMarkup(
      <>
        {values.author(image.author)} {values.licence(image.licence)}
      </>,
    );
    expect(html).toContain(`href="${image.sourceUrl}"`);
    expect(html).toContain(`href="${image.licenceUrl}"`);
    expect(values).toMatchObject({ name: image.author, license: image.licence });
  });
});
