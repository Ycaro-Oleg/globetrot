import { Text as RNText, type TextProps } from 'react-native';
import { useTheme } from '../lib/theme';

type Variant =
  'hero' | 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'label' | 'caption';

const SIZES: Record<
  Variant,
  {
    size: number;
    line: number;
    weight: 'display' | 'displayBold' | 'body' | 'bodyMedium' | 'bodySemi';
  }
> = {
  /** The first-run screens only (welcome, onboarding, account). */
  hero: { size: 34, line: 39, weight: 'display' },
  /** A screen's own title: the web's `app-page`. */
  display: { size: 26, line: 32, weight: 'displayBold' },
  title: { size: 24, line: 30, weight: 'displayBold' },
  heading: { size: 18, line: 24, weight: 'displayBold' },
  body: { size: 16, line: 23, weight: 'body' },
  bodyStrong: { size: 16, line: 22, weight: 'bodySemi' },
  label: { size: 14, line: 19, weight: 'bodySemi' },
  caption: { size: 13, line: 18, weight: 'body' },
};

/** Text in the design system's type scale; it grows with the phone's font size (capped where layouts are tight). */
export function Text({
  variant = 'body',
  tone = 'primary',
  style,
  ...rest
}: TextProps & {
  variant?: Variant;
  tone?:
    | 'primary'
    | 'secondary'
    | 'tertiary'
    | 'cta'
    | 'onCta'
    | 'onPrimary'
    | 'danger'
    | 'savings'
    | 'onSavings';
}) {
  const big = variant === 'hero' || variant === 'display' || variant === 'title';
  const theme = useTheme();
  const spec = SIZES[variant];
  const color = {
    primary: theme.color.text,
    secondary: theme.color.textSecondary,
    tertiary: theme.color.textTertiary,
    cta: theme.color.cta,
    onCta: theme.color.onCta,
    onPrimary: theme.color.onPrimary,
    danger: theme.color.danger,
    savings: theme.color.savings,
    onSavings: theme.color.onSavings,
  }[tone];
  return (
    <RNText
      // Android measures a line with one break strategy and draws it with another: a last word could go missing.
      textBreakStrategy="simple"
      maxFontSizeMultiplier={big ? 1.4 : 1.8}
      accessibilityRole={big ? 'header' : undefined}
      style={[
        {
          fontFamily: theme.font[spec.weight],
          fontSize: spec.size,
          lineHeight: spec.line,
          color,
          letterSpacing: big ? -0.5 : 0,
        },
        style,
      ]}
      {...rest}
    />
  );
}
