import {
  BRAND_BLUE,
  BRAND_CORAL,
  BRAND_LETTER_SMALL,
  BRAND_MARK_BOX,
  BRAND_PLANE,
  BRAND_PLANE_PLACE,
} from './brand-mark-svg';

/**
 * Globetrot's mark beside the wordmark (TopBar, landing, sign-in, onboarding, shared trips). Decorative: the link's
 * text names it. The letter is blue on light and white on dark: `onDark` for a surface that is always dark, and
 * `--logomark-letter` in the stylesheet of a screen that follows the theme.
 */
export function Logomark({
  className,
  size = 28,
  onDark = false,
}: {
  className?: string | undefined;
  size?: number;
  onDark?: boolean;
}) {
  return (
    <svg
      viewBox={BRAND_MARK_BOX}
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={BRAND_LETTER_SMALL}
        fillRule="evenodd"
        style={{ fill: onDark ? '#FFFFFF' : `var(--logomark-letter, ${BRAND_BLUE})` }}
      />
      <path d={BRAND_PLANE} transform={BRAND_PLANE_PLACE} fill={BRAND_CORAL} />
    </svg>
  );
}
