'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';
import { track, type ConversionEvent } from '../lib/analytics';

/** A link that records a conversion when followed (nothing is recorded unless analytics is configured). */
export function TrackedLink({
  event,
  ...props
}: ComponentProps<typeof Link> & { event: ConversionEvent }) {
  // A section of the same page is a plain anchor, so it glides there (`LandingAnchors`).
  if (typeof props.href === 'string' && props.href.startsWith('#')) {
    const { href, className, children, tabIndex } = props;
    return (
      <a
        href={href as string}
        className={className}
        tabIndex={tabIndex}
        onClick={() => track(event)}
      >
        {children}
      </a>
    );
  }
  return <Link {...props} onClick={() => track(event)} />;
}
