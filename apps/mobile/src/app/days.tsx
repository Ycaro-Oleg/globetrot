/**
 * The itinerary on the phone (#238): a day per night of the route (the domain's `tripDays`), the places planned on
 * each day, a "No day" tray, "Move to" by buttons instead of dragging, add and remove with undo, and the trip as a
 * calendar file (`tripCalendar`). Same endpoints and strings (`daysPage`) as the web's itinerary.
 */
import {
  DAY_PLACE_MINUTES_MAX,
  DAY_PLACE_MINUTES_MIN,
  toLocalDate,
  tripCalendar,
  tripDays,
} from '@globetrot/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { Screen } from '../components/screen';
import { Card, Failed, Loading } from '../components/states';
import { StartDateField } from '../components/start-date-field';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { useCurrentTrip, useDestinations } from '../lib/queries';
import { useSession } from '../lib/session';

type Place = {
  id: string;
  destinationId: string | null;
  name: string;
  minutes: number;
  day: number | null;
};

export default function Days() {
  const t = useTranslations('daysPage');
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { trip, loading } = useCurrentTrip();
  const stops = useDestinations(trip?.id ?? null);
  const [moving, setMoving] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [hours, setHours] = useState('1');
  const [note, setNote] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; day: number | null } | null>(null);

  const plan = useQuery({
    queryKey: ['day-places', trip?.id],
    enabled: !!trip,
    queryFn: async () =>
      (await api.GET('/v1/trips/{id}/day-places', { params: { path: { id: trip!.id } } })).data
        ?.places ?? [],
  });

  const days = useMemo(
    () =>
      trip
        ? tripDays({
            startDate: trip.startDate ? toLocalDate(trip.startDate) : null,
            stops: (stops.data ?? []).map((s) => ({
              id: s.id,
              nights: s.nights,
              state: 'planned' as const,
              places: [],
            })),
          })
        : [],
    [trip, stops.data],
  );

  if (loading || plan.isLoading || stops.isLoading) return <Loading />;
  if (!trip || plan.error) return <Failed onRetry={() => void plan.refetch()} />;
  const places = (plan.data ?? []) as Place[];
  const stopName = (id: string) => stops.data?.find((s) => s.id === id)?.name ?? '';
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['day-places', trip.id] });
  const hoursText = (minutes: number) => t('hours', { hours: String(minutes / 60) });

  const move = async (place: Place, day: number | null) => {
    setUndo({ id: place.id, day: place.day });
    setMoving(null);
    await api.PATCH('/v1/trips/{id}/day-places/{placeId}', {
      params: { path: { id: trip.id, placeId: place.id } },
      body: { day },
    });
    setNote(
      t('moved', {
        name: place.name,
        target: day === null ? t('tray') : t('dayLabel', { index: day }),
      }),
    );
    await refresh();
  };

  const remove = async (place: Place) => {
    await api.DELETE('/v1/trips/{id}/day-places/{placeId}', {
      params: { path: { id: trip.id, placeId: place.id } },
    });
    setNote(t('removed', { name: place.name }));
    await refresh();
  };

  const add = async () => {
    const minutes = Math.round(Number(hours.replace(',', '.')) * 60);
    if (!name.trim() || !Number.isFinite(minutes)) return;
    await api.POST('/v1/trips/{id}/day-places', {
      params: { path: { id: trip.id } },
      body: {
        name: name.trim(),
        minutes: Math.min(DAY_PLACE_MINUTES_MAX, Math.max(DAY_PLACE_MINUTES_MIN, minutes)),
      },
    });
    setName('');
    await refresh();
  };

  const exportCalendar = async () => {
    const dated = days.filter((d) => d.date !== null);
    const file = tripCalendar({
      tripId: trip.id,
      calendarName: trip.title,
      now: new Date(),
      days: dated.map((day) => ({
        index: day.index,
        date: day.date!,
        summary: t('calendarSummary', {
          index: day.index,
          stop: stopName(day.stopId) || t('noStop'),
          trip: trip.title,
        }),
        lines: places
          .filter((p) => p.day === day.index)
          .map((p) => `${p.name} · ${hoursText(p.minutes)}`),
      })),
    });
    const target = new File(Paths.cache, 'globetrot-trip.ics');
    target.create({ overwrite: true });
    target.write(file);
    await Sharing.shareAsync(target.uri, {
      mimeType: 'text/calendar',
      UTI: 'public.calendar-event',
    });
    setNote(t('calendarDone'));
  };

  const placeRow = (place: Place) => (
    <View key={place.id} style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{place.name}</Text>
          <Text variant="caption" tone="secondary">
            {hoursText(place.minutes)}
          </Text>
        </View>
        <Button
          label={t('moveTo')}
          variant="ghost"
          onPress={() => setMoving(moving === place.id ? null : place.id)}
          accessibilityHint={t('moveLabel', { name: place.name })}
        />
        <Button
          label={t('remove', { name: place.name })}
          variant="ghost"
          onPress={() => void remove(place)}
        />
      </View>
      {moving === place.id ? (
        <View accessibilityRole="menu" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={t('tray')} variant="secondary" onPress={() => void move(place, null)} />
          {days.map((day) => (
            <Button
              key={day.index}
              label={t('dayLabel', { index: day.index })}
              variant={place.day === day.index ? 'primary' : 'secondary'}
              onPress={() => void move(place, day.index)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );

  const tray = places.filter((p) => p.day === null || p.day > days.length);

  return (
    <Screen>
      <Text variant="display">{t('title')}</Text>
      {trip.startDate === null ? (
        <Text variant="body" tone="secondary">
          {t('noStartDate')}
        </Text>
      ) : null}
      <StartDateField tripId={trip.id} startDate={trip.startDate} />
      {days.length === 0 ? (
        <Text variant="body" tone="secondary">
          {t('emptyTitle')}
        </Text>
      ) : null}
      {days.map((day) => (
        <Card key={day.index}>
          <Text variant="heading">
            {t('dayLabel', { index: day.index })}
            {day.date ? ` · ${day.date}` : ''}
          </Text>
          <Text variant="caption" tone="secondary">
            {stopName(day.stopId)}
            {day.arrival ? ` · ${t('arrival')}` : ''}
            {day.departure ? ` · ${t('departureShort')}` : ''}
          </Text>
          {places.filter((p) => p.day === day.index).map(placeRow)}
        </Card>
      ))}
      <Card>
        <Text variant="heading">{t('tray')}</Text>
        <Text variant="caption" tone="secondary">
          {tray.length === 0 ? t('trayEmpty') : t('traySub')}
        </Text>
        {tray.map(placeRow)}
        <TextField label={t('fName')} value={name} onChangeText={setName} maxLength={120} />
        <TextField
          label={t('fHours')}
          value={hours}
          onChangeText={setHours}
          keyboardType="decimal-pad"
        />
        <Button label={t('fSubmit')} onPress={() => void add()} disabled={!name.trim()} />
      </Card>
      {note ? (
        <Text variant="label" tone="secondary" accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      {undo ? (
        <Button
          label={t('undo')}
          variant="secondary"
          onPress={() => {
            const place = places.find((p) => p.id === undo.id);
            setUndo(null);
            if (place) void move(place, undo.day);
          }}
        />
      ) : null}
      {trip.startDate ? (
        <Button label={t('calendar')} variant="secondary" onPress={() => void exportCalendar()} />
      ) : null}
    </Screen>
  );
}
