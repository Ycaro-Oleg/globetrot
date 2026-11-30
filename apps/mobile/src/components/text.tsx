import { Text as RNText, type TextProps } from 'react-native';
import { useTheme } from '../lib/theme';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'label' | 'caption';

const SIZES: Record<
  Variant,
  {
    size: number;
    line: number;
    weight: 'display' | 'displayBold' | 'body' | 'bodyMedium' | 'bodySemi';
  }
> = {
  display: { size: 34, line: 38, weight: 'display' },
  title: { size: 26, line: 31, weight: 'display' },
  heading: { size: 20, line: 25, weight: 'displayBold' },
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
    'primary' | 'secondary' | 'tertiary' | 'cta' | 'onCta' | 'onPrimary' | 'danger' | 'savings';
}) {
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
  }[tone];
  return (
    <RNText
      maxFontSizeMultiplier={variant === 'display' || variant === 'title' ? 1.4 : 1.8}
      accessibilityRole={variant === 'display' || variant === 'title' ? 'header' : undefined}
      style={[
        {
          fontFamily: theme.font[spec.weight],
          fontSize: spec.size,
          lineHeight: spec.line,
          color,
          letterSpacing: variant === 'display' || variant === 'title' ? -0.6 : 0,
        },
        style,
      ]}
      {...rest}
    />
  );
}
