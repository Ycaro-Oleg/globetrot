import { describe, expect, it } from 'vitest';
import { SUGGESTED_DESTINATIONS } from './catalog';
import { DESTINATION_IMAGES, destinationImage, IMAGE_LICENCES, imageSrc } from './images';

describe('destination images', () => {
  it('gives every suggested destination an image', () => {
    for (const destination of SUGGESTED_DESTINATIONS) {
      expect(destinationImage('destination', destination.id), destination.id).not.toBeNull();
    }
  });

  it('records source, author and an allowed licence for every image, with credit wherever it asks for it', () => {
    const ids = new Set<string>();
    for (const image of DESTINATION_IMAGES) {
      expect(ids.has(image.id), image.id).toBe(false);
      ids.add(image.id);
      expect(image.sourceUrl, image.id).toMatch(
        /^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/,
      );
      expect(image.author.trim(), image.id).not.toBe('');
      expect(IMAGE_LICENCES, image.id).toContain(image.licence);
      expect(image.licence, image.id).not.toMatch(/NC|ND|editorial/i);
      expect(image.licenceUrl, image.id).toMatch(/^https:\/\//);
      expect(image.creditRequired, image.id).toBe(/^CC BY/.test(image.licence));
    }
  });

  it('points at the app’s own copies, never the stock site', () => {
    const image = destinationImage('destination', 'japan')!;
    expect(imageSrc(image, 960)).toBe('/imagery/destination-japan-960.webp');
  });
});
