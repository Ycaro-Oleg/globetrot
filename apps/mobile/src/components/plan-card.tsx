import { View } from 'react-native';
import { useTheme } from '../lib/theme';
import { Icon } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/** One thing to buy on the offer: its name, its price and what it brings. A radio: the footer has the one button. */
export function PlanCard({
  name,
  price,
  priceNote,
  lines,
  selected,
  onPress,
}: {
  name: string;
  price: string;
  priceNote?: string | null;
  lines: readonly string[];
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={[name, price, priceNote, ...lines].filter(Boolean).join('. ')}
      style={{
        borderRadius: 20,
        padding: 16,
        gap: 10,
        backgroundColor: theme.color.card,
        borderWidth: 2,
        borderColor: selected ? theme.color.primary : theme.color.hairline,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">{name}</Text>
          <Text variant="bodyStrong">{price}</Text>
          {priceNote ? (
            <Text variant="caption" tone="secondary">
              {priceNote}
            </Text>
          ) : null}
        </View>
        <RadioMark selected={selected} />
      </View>
      <View style={{ gap: 6 }}>
        {lines.map((line) => (
          <View key={line} style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ paddingTop: 2 }}>
              <Icon name="check" size={16} color={theme.color.savings} />
            </View>
            <Text variant="label" tone="secondary" style={{ flex: 1 }}>
              {line}
            </Text>
          </View>
        ))}
      </View>
    </PressableScale>
  );
}

/** The ring that fills with a check: chosen is said by shape, not only by colour. */
export function RadioMark({ selected }: { selected: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: selected ? theme.color.primary : theme.color.outline,
        backgroundColor: selected ? theme.color.primary : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {selected ? (
        <Icon name="check" size={14} strokeWidth={3} color={theme.color.onPrimary} />
      ) : null}
    </View>
  );
}
