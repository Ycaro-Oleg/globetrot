import { IMAGE_ASPECT, IMAGE_WIDTHS, imageSrc, type DestinationImage } from '@globetrot/domain';
import type { ReactNode } from 'react';
import styles from './destination-photo.module.css';

const LARGEST = IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1]!;

/**
 * One of the app's own destination photos (issue #198): served from `public/imagery`, so the visitor's browser
 * asks no stock site for anything, at the width the layout needs (`sizes`), in a fixed 3:2 box so nothing jumps
 * while it loads. Lazy unless it is the page's main image (`priority`).
 */
export function DestinationPhoto({
  image,
  alt,
  sizes,
  priority = false,
  className,
}: {
  image: DestinationImage;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string | undefined;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the app's own copies, already resized to these widths
    <img
      className={className ? `${styles.photo} ${className}` : styles.photo}
      src={imageSrc(image, LARGEST)}
      srcSet={IMAGE_WIDTHS.map((width) => `${imageSrc(image, width)} ${width}w`).join(', ')}
      sizes={sizes}
      width={LARGEST}
      height={(LARGEST * IMAGE_ASPECT.height) / IMAGE_ASPECT.width}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
    />
  );
}

/**
 * The values for `imagery.credit` ("Photo: author · licence · Wikimedia Commons"): the author links to the
 * original's page and the licence to its text, as CC BY and CC BY-SA ask.
 */
export function creditValues(image: DestinationImage) {
  return {
    name: image.author,
    license: image.licence,
    author: (chunks: ReactNode) => (
      <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer">
        {chunks}
      </a>
    ),
    licence: (chunks: ReactNode) => (
      <a href={image.licenceUrl} target="_blank" rel="license noopener noreferrer">
        {chunks}
      </a>
    ),
  };
}
