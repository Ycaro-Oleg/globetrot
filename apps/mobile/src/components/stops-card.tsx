import { router } from 'expo-router';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import type { useDestinations } from '../lib/queries';
import { useTheme } from '../lib/theme';
import { Button } from './button';
import { Group, ListRow } from './list-row';
import { Card, Skeleton } from './states';
import { Text } from './text';

/** Stops shown on the trip's home; a longer route continues on the map. */
const SHOWN = 5;

/** The trip's stops in order, each with its nights. */
export function StopsCard({
  stops,
  canEdit,
}: {
  stops: ReturnType<typeof useDestinations>;
  canEdit: boolean;
}) {
  const t = useTranslations('workspace');
  const th = useTranslations('mobile.home');
  const tb = useTranslations('mobile.board');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const open = () => router.push('/board');
  const list = stops.data;
  if (!list && !stops.isError) return <Skeleton height={140} />;
  if (!list || list.length === 0) {
    return (
      <Card>
        <Text variant="heading" accessibilityRole="header">
          {t('places')}
        </Text>
        <Text variant="body" tone="secondary">
          {list ? t('placesEmpty') : tc('error')}
        </Text>
        {!list ? (
          <Button label={tc('retry')} variant="secondary" onPress={() => void stops.refetch()} />
        ) : canEdit ? (
          <Button label={tb('openMap')} icon="map" variant="secondary" onPress={open} />
        ) : null}
      </Card>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <Text variant="heading" accessibilityRole="header">
        {t('places')}
      </Text>
      <Group>
        {list.slice(0, SHOWN).map((stop, i) => (
          <View
            key={stop.id}
            accessible
            accessibilityLabel={`${i + 1}. ${stop.name}, ${t('nights', { count: stop.nights })}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 56,
              paddingHorizontal: 16,
              paddingVertical: 8,
            }}
          >
            <View
              style={{
                minWidth: 28,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.primary,
              }}
            >
              <Text variant="caption" tone="onPrimary" maxFontSizeMultiplier={1.3}>
                {i + 1}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{stop.name}</Text>
              <Text variant="caption" tone="secondary">
                {t('nights', { count: stop.nights })}
              </Text>
            </View>
          </View>
        ))}
        <ListRow
          icon="map"
          title={
            list.length > SHOWN
              ? th('moreStops', { count: list.length - SHOWN })
              : canEdit
                ? t('editOnMap')
                : t('fit')
          }
          onPress={open}
        />
      </Group>
    </View>
  );
}
