import { View } from 'react-native';
import { useTheme } from '../lib/theme';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/** One answer of an onboarding question: a large white card with an emoji. Selected shows a check, not just color. */
export function OptionCard({
  emoji,
  label,
  selected,
  onPress,
}: {
  emoji: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      style={{
        minHeight: 64,
        borderRadius: 22,
        backgroundColor: theme.color.card,
        borderWidth: 2,
        borderColor: selected ? theme.color.text : 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 14,
        gap: 14,
        boxShadow: theme.dark ? undefined : '0 6px 18px rgba(28, 28, 30, 0.06)',
      }}
    >
      <Text
        style={{ fontSize: 26, lineHeight: 32 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {emoji}
      </Text>
      <Text variant="bodyStrong" style={{ flex: 1 }}>
        {label}
      </Text>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: selected ? theme.color.text : theme.color.outline,
          backgroundColor: selected ? theme.color.text : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selected ? (
          <Text variant="caption" tone="onPrimary" style={{ lineHeight: 16 }}>
            ✓
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
}
