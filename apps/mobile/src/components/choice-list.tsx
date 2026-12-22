import { View } from 'react-native';
import { useTheme } from '../lib/theme';
import { Icon } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/** One answer out of a list that is too long, or too wordy, for `Segmented`: the chosen one has a check. */
export function ChoiceList<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Names the group for a screen reader. */
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value) => void;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            haptic="selection"
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected, checked: selected }}
            style={{
              minHeight: 52,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 8,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: theme.color.hairline,
            }}
          >
            <Text variant={selected ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>
              {option.label}
            </Text>
            <View style={{ width: 22 }}>
              {selected ? <Icon name="check" color={theme.color.text} strokeWidth={2.4} /> : null}
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}
