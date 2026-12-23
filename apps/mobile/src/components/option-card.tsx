import { useTheme } from '../lib/theme';
import { RadioMark } from './plan-card';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/**
 * One answer of an onboarding question: a large white card with an emoji. Selected shows a check, not just color.
 * `tile` is the small one for long lists: it shares a row or stacks tightly, and its border says it is chosen.
 */
export function OptionCard({
  emoji,
  label,
  selected,
  onPress,
  tile = false,
}: {
  emoji: string;
  label: string;
  selected: boolean;
  onPress: () => void;
  tile?: boolean;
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
        minHeight: tile ? 52 : 64,
        borderRadius: tile ? 16 : 22,
        backgroundColor: theme.color.card,
        borderWidth: 2,
        borderColor: selected ? theme.color.text : 'transparent',
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: tile ? 12 : 20,
        paddingVertical: tile ? 6 : 14,
        gap: tile ? 8 : 14,
        boxShadow: theme.dark ? undefined : '0 6px 18px rgba(28, 28, 30, 0.06)',
      }}
    >
      <Text
        style={tile ? { fontSize: 20, lineHeight: 26 } : { fontSize: 26, lineHeight: 32 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {emoji}
      </Text>
      <Text variant={tile ? 'label' : 'bodyStrong'} style={{ flex: 1 }}>
        {label}
      </Text>
      {tile && !selected ? null : <RadioMark selected={selected} />}
    </PressableScale>
  );
}
