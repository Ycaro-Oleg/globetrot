/**
 * While travelling: today's day of the trip, where the person is and what they planned for today, with a way to get
 * there from each place, then where they sleep and a look at tomorrow. Nothing planned today offers the itinerary and
 * Pip (when on). Works from the saved copy. The web's `on-the-road.tsx`, with the same strings (`todayPage.road`).
 */
import { directionsUrl } from '@globetrot/client-core';
import { toLocalDate, tripDays, type LocalDate } from '@globetrot/domain';
import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { Button } from './button';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { useSnackbar } from './snackbar';
import { Card } from './states';
import { Text } from './text';

export interface RoadStop {
  readonly id: string;
  readonly name: string;
  readonly nights: number;
  readonly spots?: readonly { readonly name: string; readonly kind: string }[];
}

export interface RoadPlace {
  readonly id: string;
  readonly name: string;
  readonly minutes: number;
  readonly day: number | null;
  readonly destinationId: string | null;
}

/** The trip's day it is today, with the trip's length and the next day; null outside the trip's dates. */
export function roadDay(startDate: string | null, stops: readonly RoadStop[], today: LocalDate) {
  if (!startDate || stops.length === 0) return null;
  const days = tripDays({
    startDate: toLocalDate(startDate.slice(0, 10)),
    stops: stops.map((s) => ({ id: s.id, nights: s.nights, state: 'planned', places: [] })),
  });
  const current = days.find((day) => day.date === today);
  if (!current) return null;
  return {
    current,
    total: days.length,
    next: days.find((day) => day.index === current.index + 1) ?? null,
  };
}

export function OnTheRoad({
  startDate,
  stops,
  places,
  pip,
  today,
}: {
  startDate: string | null;
  stops: readonly RoadStop[];
  /** Undefined while the plan is not known: then nothing is said about it. */
  places: readonly RoadPlace[] | undefined;
  pip: boolean;
  today: LocalDate;
}) {
  const t = useTranslations('todayPage.road');
  const th = useTranslations('mobile.home');
  const tp = useTranslations('pipPage.askFrom');
  const theme = useTheme();
  const { show } = useSnackbar();
  const road = roadDay(startDate, stops, today);
  if (!road) return null;
  const { current, next } = road;
  const nameOf = (id: string | null) => stops.find((stop) => stop.id === id)?.name ?? '';
  const stop = nameOf(current.stopId);
  const todays = places?.filter((place) => place.day === current.index);
  // On the last day there is no night ahead.
  const beds = current.departure
    ? []
    : (stops.find((s) => s.id === current.stopId)?.spots ?? []).filter((s) => s.kind === 'stay');

  const open = (place: string, city: string) =>
    void Linking.openURL(directionsUrl(place, city)).catch(() =>
      show({ message: th('directionsFailed') }),
    );
  const row = (key: string, name: string, detail: string, city: string, stay = false) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
      {stay ? <Icon name="stay" color={theme.color.textSecondary} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{name}</Text>
        <Text variant="caption" tone="secondary">
          {detail}
        </Text>
      </View>
      <IconButton
        icon="directions"
        label={th('directionsTo', { place: name })}
        onPress={() => open(name, city)}
      />
    </View>
  );

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="label" tone="secondary">
          {t('day', { day: current.index, total: road.total })}
        </Text>
        <Text variant="title">
          {current.departure
            ? t('departure', { stop })
            : current.arrival
              ? t('arrival', { stop })
              : t('in', { stop })}
        </Text>
      </View>
      {todays?.map((place) =>
        row(
          place.id,
          place.name,
          t('minutes', { minutes: place.minutes }),
          nameOf(place.destinationId) || stop,
        ),
      )}
      {todays?.length === 0 ? (
        <>
          <Text variant="body" tone="secondary">
            {t('empty')}
          </Text>
          <Button
            label={t('itinerary')}
            icon="days"
            variant="secondary"
            onPress={() => router.push('/days')}
          />
          {pip ? (
            <Button label={tp('today')} variant="ghost" onPress={() => router.push('/pip')} />
          ) : null}
        </>
      ) : null}
      {beds.map((bed) => row(`stay-${bed.name}`, bed.name, th('stay'), stop, true))}
      {next === null || places ? (
        <View style={{ borderTopWidth: 1, borderTopColor: theme.color.hairline, paddingTop: 12 }}>
          <Text variant="body" tone="secondary">
            {next === null
              ? t('lastDay')
              : t('tomorrow', {
                  stop: nameOf(next.stopId),
                  count: places!.filter((place) => place.day === next.index).length,
                })}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}
