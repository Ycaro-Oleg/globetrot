'use client';

import { useEffect } from 'react';

/**
 * The landing's scroll story (GSAP ScrollTrigger), on top of the plain page: everything below works and reads the
 * same without scripts or with reduced motion, where none of this runs.
 *
 * - `[data-words]`: a heading's words come into focus (blur to sharp) one after another as it scrolls up.
 * - `[data-pass-route]`: the trip pass's plane flies from one airport to the other.
 */
export function LandingScroll() {
  useEffect(() => {
    if (
      document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    let revert: (() => void) | undefined;
    let cancelled = false;
    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(
      ([{ gsap }, { ScrollTrigger }]) => {
        if (cancelled) return;
        gsap.registerPlugin(ScrollTrigger);

        const context = gsap.context(() => {
          // Words come into focus one after another.
          document.querySelectorAll<HTMLElement>('[data-words]').forEach((heading) => {
            gsap.fromTo(
              heading.querySelectorAll('[data-word]'),
              // Focus only: the colour stays full, so the text never drops below its contrast.
              { filter: 'blur(6px)', y: 10 },
              {
                filter: 'blur(0px)',
                y: 0,
                stagger: 0.12,
                ease: 'power1.out',
                scrollTrigger: { trigger: heading, start: 'top 88%', end: 'top 45%', scrub: 0.5 },
              },
            );
          });

          document.querySelectorAll<HTMLElement>('[data-pass-route]').forEach((route) => {
            gsap.fromTo(
              route,
              { '--flown': 0 },
              {
                '--flown': 1,
                ease: 'none',
                scrollTrigger: { trigger: route, start: 'top 92%', end: 'top 35%', scrub: 0.6 },
              },
            );
          });
        });

        revert = () => context.revert();
      },
    );
    return () => {
      cancelled = true;
      revert?.();
    };
  }, []);
  return null;
}

/** A heading's text split into words for `[data-words]` (the text reads the same; the spans are only for motion). */
export function Words({ text }: { text: string }) {
  const words = text.split(' ');
  return (
    <>
      {words.map((word, index) => (
        <span key={index}>
          <span data-word style={{ display: 'inline-block' }}>
            {word}
          </span>
          {index < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </>
  );
}
