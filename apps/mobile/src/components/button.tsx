import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../lib/theme';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/** The coral call to action (`primary`), the quiet one (`secondary`) and a text link (`ghost`). 56 pt tall. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  accessibilityHint?: string;
}) {
  const theme = useTheme();
  const inactive = disabled || busy;
  const background =
    variant === 'primary'
      ? theme.color.cta
      : variant === 'secondary'
        ? theme.color.card
        : 'transparent';
  const tone = variant === 'primary' ? 'onCta' : 'primary';
  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      haptic={variant === 'primary' ? 'light' : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      style={{
        minHeight: variant === 'ghost' ? theme.hit : 56,
        borderRadius: theme.radius.button,
        backgroundColor: background,
        borderWidth: variant === 'secondary' ? 1 : 0,
        borderColor: theme.color.outline,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {busy ? (
          <ActivityIndicator color={variant === 'primary' ? theme.color.onCta : theme.color.text} />
        ) : null}
        <Text
          variant="bodyStrong"
          tone={tone}
          style={variant === 'ghost' ? { textDecorationLine: 'underline' } : null}
        >
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}
