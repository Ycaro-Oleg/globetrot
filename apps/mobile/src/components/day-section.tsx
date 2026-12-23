/** One day of the itinerary: its number and date in words, the stop, the move from the last city, and its places. */
import type { BoardDay, BoardPlace } from '@globetrot/client-core';
import { formatLocalDate, type SupportedLocale } from '@globetrot/i18n';
import type { ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { IconButton } from './icon-button';
import { Group, ListRow } from './list-row';
import { Card } from './states';
import { Text } from './text';

const LEGS = ['flight', 'train', 'bus', 'car', 'boat', 'walk', 'other'] as const;
type Leg = (typeof LEGS)[number];
const legOf = (mode: string): Leg => LEGS.find((leg) => leg === mode) ?? 'other';

/** A visit's time the way people say it: "45 min", "2 h", "1 h 15". */
export function useDuration() {
  const t = useTranslations('daysPage');
  return (minutes: number) =>
    minutes < 60
      ? t('minutes', { minutes })
      : minutes % 60 === 0
        ? t('hours', { hours: String(minutes / 60) })
        : t('hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
}

/** "quinta-feira, 10 de junho": the year is in the start date. */
export const dayInWords = (date: string, locale: SupportedLocale) =>
  formatLocalDate(date, locale, { weekday: 'long', day: 'numeric', month: 'long' });

export function DaySection({
  day,
  today,
  stopName,
  onAdd,
  onMenu,
  onLayout,
}: {
  day: BoardDay;
  today: boolean;
  stopName: (id: string | null) => string;
  /** Left out for someone who can only see the trip. */
  onAdd?: () => void;
  onMenu?: (place: BoardPlace) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const t = useTranslations('daysPage');
  const td = useTranslations('mobile.days');
  const tt = useTranslations('todayPage');
  const { locale } = useLocale();
  const theme = useTheme();
  const label = t('dayLabel', { index: day.index });
  const where = [
    stopName(day.stopId),
    day.arrival && day.index > 1 ? t('arrival') : null,
    day.hours > 0
      ? t('hours', {
          hours: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(day.hours),
        })
      : null,
    day.load === 'full' ? t('full') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={{ gap: 10 }} onLayout={onLayout}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Text variant="heading" accessibilityRole="header">
              {label}
            </Text>
            {today ? (
              <View
                style={{
                  backgroundColor: theme.color.primary,
                  borderRadius: theme.radius.chip,
                  paddingHorizontal: 10,
                  paddingVertical: 2,
                }}
              >
                <Text variant="caption" tone="onPrimary">
                  {tt('title')}
                </Text>
              </View>
            ) : null}
          </View>
          {day.date ? <Text variant="label">{dayInWords(day.date, locale)}</Text> : null}
          <Text variant="caption" tone="secondary">
            {where}
          </Text>
        </View>
        {onAdd ? (
          <IconButton icon="add" label={td('addTo', { day: label })} onPress={onAdd} />
        ) : null}
      </View>
      {day.travel ? (
        <Text variant="caption" tone="secondary">
          {t('travel', {
            mode: t(`legs.${legOf(day.travel.mode)}`),
            from: day.travel.from,
            to: day.travel.to,
          })}
        </Text>
      ) : null}
      {day.departure ? (
        <Text variant="caption" tone="secondary">
          {t('departure')}
        </Text>
      ) : null}
      {day.places.length > 0 ? (
        <PlaceRows
          places={day.places}
          onMenu={onMenu}
          note={(place) =>
            // A place of another city on this day: say it, never block it.
            place.destinationId !== null && place.destinationId !== day.stopId
              ? t('outside', { stop: stopName(day.stopId) })
              : null
          }
        />
      ) : (
        <Card>
          <Text variant="body" tone="secondary">
            {t('freeDay')}
          </Text>
        </Card>
      )}
    </View>
  );
}

/** The places of a day (or of "No day"): the name, how long it takes, and one button with everything else. */
export function PlaceRows({
  places,
  note,
  onMenu,
}: {
  places: readonly BoardPlace[];
  note?: (place: BoardPlace) => string | null;
  onMenu?: ((place: BoardPlace) => void) | undefined;
}): ReactNode {
  const td = useTranslations('mobile.days');
  const duration = useDuration();
  return (
    <Group>
      {places.map((place) => (
        <View
          key={place.id}
          style={{ flexDirection: 'row', alignItems: 'center', paddingRight: onMenu ? 6 : 0 }}
        >
          <View style={{ flex: 1 }}>
            <ListRow
              title={place.name}
              detail={[duration(place.minutes), note?.(place)].filter(Boolean).join(' · ')}
            />
          </View>
          {onMenu ? (
            <IconButton
              icon="more"
              variant="plain"
              label={td('menu', { name: place.name })}
              onPress={() => onMenu(place)}
            />
          ) : null}
        </View>
      ))}
    </Group>
  );
}
