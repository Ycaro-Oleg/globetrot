import { View } from 'react-native';
import { useTheme } from '../lib/theme';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/** One choice out of a few, sharing the row equally; the chosen one is near-black (coral is for the one action). */
export function Segmented<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Names the group for a screen reader. */
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        padding: 4,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.color.hairline,
        backgroundColor: theme.color.card,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            haptic="selection"
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, checked: selected }}
            containerStyle={{ flex: 1 }}
            style={{
              minHeight: 44,
              borderRadius: 12,
              paddingHorizontal: 6,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: selected ? theme.color.primary : 'transparent',
            }}
          >
            <Text
              variant="label"
              tone={selected ? 'onPrimary' : 'secondary'}
              style={{ textAlign: 'center' }}
              maxFontSizeMultiplier={1.3}
            >
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}
