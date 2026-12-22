import { ScrollView, View } from 'react-native';
import { useTheme } from '../lib/theme';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/**
 * One choice out of many short ones, under its label: chips that wrap, or one scrolling row (`row`) for a long run
 * such as a trip's days. The chosen one is near-black.
 */
export function ChoiceChips<Value extends string | number | null>({
  label,
  options,
  value,
  onChange,
  row,
}: {
  label: string;
  options: readonly { value: Value; label: string; hint?: string }[];
  value: Value;
  onChange: (value: Value) => void;
  row?: boolean;
}) {
  const theme = useTheme();
  const chips = options.map((option) => {
    const selected = option.value === value;
    return (
      <PressableScale
        key={String(option.value)}
        haptic="selection"
        onPress={() => onChange(option.value)}
        accessibilityRole="radio"
        accessibilityLabel={option.hint ? `${option.label}, ${option.hint}` : option.label}
        accessibilityState={{ selected, checked: selected }}
        style={{
          minHeight: 48,
          minWidth: 48,
          paddingHorizontal: 16,
          paddingVertical: 8,
          borderRadius: theme.radius.chip,
          borderWidth: 1,
          borderColor: selected ? theme.color.primary : theme.color.outline,
          backgroundColor: selected ? theme.color.primary : theme.color.card,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="label" tone={selected ? 'onPrimary' : 'primary'}>
          {option.label}
        </Text>
      </PressableScale>
    );
  });
  return (
    <View style={{ gap: 8 }}>
      <Text variant="label">{label}</Text>
      {row ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          // To the sheet's edges, so the row visibly goes on.
          style={{ marginHorizontal: -20 }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
        >
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={label}
            style={{ flexDirection: 'row', gap: 8 }}
          >
            {chips}
          </View>
        </ScrollView>
      ) : (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={label}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        >
          {chips}
        </View>
      )}
    </View>
  );
}
