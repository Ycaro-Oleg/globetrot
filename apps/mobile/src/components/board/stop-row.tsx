import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { flagEmoji } from '../../lib/flags';
import type { Stop } from '../../lib/route';
import { useTheme } from '../../lib/theme';
import { Icon } from '../icon';
import { IconButton } from '../icon-button';
import { PressableScale } from '../pressable-scale';
import { Text } from '../text';

/** A stop in the route's list, numbered and coloured like its pin. The row shows it on the map, the arrow opens it. */
export function StopRow({
  stop,
  index,
  selected,
  onSelect,
  onOpen,
}: {
  stop: Stop;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile.board');
  const nights = t('nights', { count: stop.nights });
  const [fill, ink] = stop.visited
    ? ([theme.color.savings, 'onSavings'] as const)
    : ([theme.color.cta, 'onCta'] as const);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: selected ? theme.color.primary : 'transparent',
        backgroundColor: selected ? theme.color.primaryTint : 'transparent',
      }}
    >
      <PressableScale
        onPress={onSelect}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${index + 1}. ${stop.name}, ${nights}${stop.visited ? `, ${t('visited')}` : ''}`}
        containerStyle={{ flex: 1 }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 60,
          paddingLeft: 8,
          paddingVertical: 8,
        }}
      >
        <View
          style={{
            minWidth: 32,
            height: 32,
            paddingHorizontal: 6,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: fill,
          }}
        >
          <Text variant="label" tone={ink} maxFontSizeMultiplier={1.2}>
            {index + 1}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">
            {flagEmoji(stop.countryCode ?? '')} {stop.name}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
            <Text variant="caption" tone="secondary">
              {nights}
            </Text>
            {stop.visited ? (
              <>
                <Icon name="check" size={14} strokeWidth={2.5} color={theme.color.savings} />
                <Text variant="caption" tone="secondary">
                  {t('visited')}
                </Text>
              </>
            ) : null}
          </View>
        </View>
      </PressableScale>
      <IconButton
        icon="next"
        variant="plain"
        label={t('details', { place: stop.name })}
        onPress={onOpen}
      />
    </View>
  );
}
