import { BRAND_BLUE, BRAND_LETTER_PLAIN, BRAND_PICTURE_BOX, brandMarkSrc } from './brand-mark-svg';
import { SITE_NAME } from './site';

/**
 * Globetrot's mark drawn for `ImageResponse`: white on a blue tile for the Apple touch icon and the installable app's
 * icons. `padding` leaves room for maskable icons, whose edges a launcher may crop. `tile: false` is the browser tab's:
 * the blue letter on the tab's own colour, without the runway's markings, which would blur at 16 px.
 */
export function BrandMark({
  size,
  padding = 0,
  tile = true,
}: {
  size: number;
  padding?: number;
  tile?: boolean;
}) {
  const mark = size - padding * 2;
  const src = tile
    ? brandMarkSrc({ colour: '#FFFFFF', box: BRAND_PICTURE_BOX })
    : brandMarkSrc({ letter: BRAND_LETTER_PLAIN });
  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: tile ? BRAND_BLUE : 'transparent',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain elements, not next/image */}
      <img src={src} width={mark} height={mark} alt="" />
    </div>
  );
}

/** The mark and the name side by side, for the share images (light backgrounds, white palette). */
export function BrandLockup({ fontSize, color }: { fontSize: number; color: string }) {
  const mark = Math.round(fontSize * 1.35);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(fontSize * 0.35) }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain elements, not next/image */}
      <img src={brandMarkSrc()} width={mark} height={mark} alt="" />
      <div style={{ display: 'flex', fontSize, fontWeight: 800, letterSpacing: -1, color }}>
        {SITE_NAME}
      </div>
    </div>
  );
}
