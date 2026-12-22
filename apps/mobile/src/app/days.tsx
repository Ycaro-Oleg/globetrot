/**
 * The itinerary on the phone: a section per day of the route (the domain's `tripDays`, one per night and the day you
 * leave) with its places, and "No day" for the ones still waiting. Each place has one menu (move, directions, edit,
 * remove with Undo); a place is added straight to a day, typed or picked from the map's pins and the ideas near the
 * stop. While travelling it opens on today. The trip goes to the phone's calendar as a file (`tripCalendar`).
 */
import { buildBoard, type BoardPlace } from '@globetrot/client-core';
import { toLocalDate, tripCalendar, tripDays } from '@globetrot/domain';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { DaySection, PlaceRows, useDuration } from '../components/day-section';
import { IconButton } from '../components/icon-button';
import { AddPlaceSheet, PlaceSheet } from '../components/place-sheets';
import { Screen } from '../components/screen';
import { useSnackbar } from '../components/snackbar';
import { StartDateField, toCalendarDate } from '../components/start-date-field';
import { Card, Failed, OfflineNote, Skeleton } from '../components/states';
import { Text } from '../components/text';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip, useDestinations } from '../lib/queries';
import { useTheme } from '../lib/theme';
import { useDayPlan } from '../lib/use-day-plan';

const STAMPS = [
  'dest',
  'route',
  'budget',
  'saved',
  'docs',
  'stays',
  'itin',
  'check',
  'ready',
] as const;

export default function Days() {
  const t = useTranslations('daysPage');
  const tl = useTranslations('mobile.lists');
  const theme = useTheme();
  const { locale } = useLocale();
  const { show } = useSnackbar();
  const duration = useDuration();
  const { trip, loading, error: tripError, refetch } = useCurrentTrip();
  const stops = useDestinations(trip?.id ?? null);
  const { plan, busy, add, move, remove, edit, fromMap } = useDayPlan(trip?.id ?? null);
  const [menu, setMenu] = useState<BoardPlace | null>(null);
  const [adding, setAdding] = useState<{ day: number | null } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [today] = useState(() => toCalendarDate(new Date()));
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const opened = useRef(false);

  if (!trip && !loading)
    return (
      <Screen title={t('title')}>
        {tripError ? (
          <Failed onRetry={() => void refetch()} />
        ) : (
          <>
            <Text variant="body" tone="secondary">
              {t('noTrip')}
            </Text>
            <Button label={t('goTrips')} onPress={() => router.push('/trips')} />
          </>
        )}
      </Screen>
    );
  const again = () => Promise.all([plan.refetch(), stops.refetch()]);
  if (!trip || !plan.data || !stops.data)
    return (
      <Screen title={t('title')}>
        {trip && ((plan.error && !plan.data) || (stops.error && !stops.data)) ? (
          <Failed onRetry={() => void again()} />
        ) : (
          <>
            <Skeleton height={56} />
            <Skeleton height={140} />
            <Skeleton height={140} />
          </>
        )}
      </Screen>
    );

  const canEdit = trip.role !== 'viewer';
  const places = plan.data;
  const route = stops.data.map((stop) => ({
    id: stop.id,
    name: stop.name,
    nights: stop.nights,
    legMode: stop.legMode ?? null,
    spots: stop.spots ?? [],
  }));
  const board = buildBoard(
    tripDays({
      startDate: trip.startDate ? toLocalDate(trip.startDate.slice(0, 10)) : null,
      stops: route.map((stop) => ({
        id: stop.id,
        nights: stop.nights,
        state: 'planned',
        places: [],
      })),
    }),
    route,
    places,
  );
  const stopName = (id: string | null) => route.find((stop) => stop.id === id)?.name ?? '';
  const dayName = (day: number | null) =>
    day === null ? t('tray') : t('dayLabel', { index: day });
  const todayIndex = board.days.find((day) => day.date === today)?.index ?? null;
  const pinned = route.some((stop) =>
    stop.spots.some((spot) => spot.kind !== 'stay' && spot.kind !== 'transport'),
  );

  /** What a change did, with the stamp it earned when it earned one ("every day has a plan"). */
  const said = (message: string, earned: readonly string[] = []) => {
    const names = STAMPS.filter((key) => earned.includes(key)).map((key) =>
      tl(`stampNames.${key}`),
    );
    if (names.length === 0) return message;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    return `${message}. ${tl('newStamp', { name: names.join(', ') })}`;
  };
  /** The place after this one on its day: Undo puts it back before it. */
  const nextOf = (place: BoardPlace) => {
    const sameDay = places.filter((p) => p.day === place.day);
    return sameDay[sameDay.findIndex((p) => p.id === place.id) + 1]?.id;
  };

  const moveTo = async (place: BoardPlace, day: number | null) => {
    const next = nextOf(place);
    const result = await move(place, day);
    if (result.ok)
      show({
        message: said(
          t('moved', { name: place.name, target: dayName(day) }),
          result.data?.stampsEarned,
        ),
        action: {
          label: t('undo'),
          onPress: () => void move({ ...place, day }, place.day, next),
        },
      });
  };
  const removePlace = async (place: BoardPlace) => {
    const next = nextOf(place);
    const result = await remove(place);
    if (result.ok)
      show({
        message: t('removed', { name: place.name }),
        action: {
          label: t('undo'),
          onPress: () =>
            void add(place, place.day, next ? { beforeId: next } : {}).then((back) => {
              if (!back.ok) show({ message: t('actionError') });
            }),
        },
      });
  };
  const spread = async () => {
    const result = await fromMap();
    if (result.ok) show({ message: said(t('spreadDone'), result.data?.stampsEarned) });
  };

  const exportCalendar = async () => {
    setExporting(true);
    try {
      const file = tripCalendar({
        tripId: trip.id,
        calendarName: trip.title,
        now: new Date(),
        days: board.days.flatMap((day) =>
          day.date === null
            ? []
            : [
                {
                  index: day.index,
                  date: day.date,
                  summary: t('calendarSummary', {
                    index: day.index,
                    stop: day.stop?.name ?? t('noStop'),
                    trip: trip.title,
                  }),
                  lines: day.places.map((place) => `${place.name} · ${duration(place.minutes)}`),
                },
              ],
        ),
      });
      const target = new File(Paths.cache, 'globetrot-trip.ics');
      target.create({ overwrite: true });
      // Asynchronous: shared before it ends, the other app reads an empty file.
      await target.write(file);
      await Sharing.shareAsync(target.uri, {
        mimeType: 'text/calendar',
        UTI: 'public.calendar-event',
      });
    } catch {
      show({ message: t('actionError') });
    } finally {
      setExporting(false);
    }
  };

  /** Travelling: the first time today is on the screen, the screen goes to it. */
  const openOn = (event: LayoutChangeEvent) => {
    if (opened.current) return;
    opened.current = true;
    const { y } = event.nativeEvent.layout;
    requestAnimationFrame(() =>
      scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: false }),
    );
  };

  return (
    <Screen
      title={t('title')}
      scroll={false}
      actions={
        trip.startDate && board.days.length > 0 ? (
          <IconButton
            icon="calendar"
            variant="plain"
            label={t('calendar')}
            disabled={exporting}
            onPress={() => void exportCalendar()}
          />
        ) : null
      }
      footer={
        board.days.length === 0 ? (
          canEdit ? (
            <Button label={t('goBoard')} onPress={() => router.push('/board')} />
          ) : null
        ) : canEdit ? (
          <Button label={t('addPlace')} icon="add" onPress={() => setAdding({ day: todayIndex })} />
        ) : null
      }
    >
      <ScrollView
        ref={scroll}
        // The screen's own padding goes inside, so the content scrolls edge to edge.
        style={{ flex: 1, margin: -16 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 20 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void again().finally(() => setRefreshing(false));
            }}
            tintColor={theme.color.text}
            colors={[theme.color.text]}
            progressBackgroundColor={theme.color.card}
          />
        }
      >
        {plan.error || stops.error ? <OfflineNote onRetry={() => void again()} /> : null}
        <StartDateField tripId={trip.id} startDate={trip.startDate} readOnly={!canEdit} />
        {board.days.length === 0 ? (
          <Card>
            <Text variant="heading">{t('emptyTitle')}</Text>
            <Text variant="body" tone="secondary">
              {t('noStops')}
            </Text>
          </Card>
        ) : places.length > 0 ? (
          <Text variant="label" tone="secondary">
            {t('summary', {
              days: board.days.length,
              hours: t('hours', {
                hours: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
                  board.totalHours,
                ),
              }),
              full: board.fullDays,
            })}
          </Text>
        ) : canEdit ? (
          <Card>
            <Text variant="heading">{t('startTitle', { days: board.days.length })}</Text>
            {pinned ? (
              <Button
                label={t('startSpread')}
                variant="secondary"
                busy={busy === 'from-map'}
                onPress={() => void spread()}
              />
            ) : null}
          </Card>
        ) : null}
        {board.tray.length > 0 ? (
          <TraySection places={board.tray} onMenu={canEdit ? setMenu : undefined} stop={stopName} />
        ) : null}
        {board.days.map((day) => (
          <DaySection
            key={day.index}
            day={day}
            today={day.index === todayIndex}
            stopName={stopName}
            {...(canEdit ? { onAdd: () => setAdding({ day: day.index }), onMenu: setMenu } : {})}
            {...(day.index === todayIndex ? { onLayout: openOn } : {})}
          />
        ))}
      </ScrollView>
      <PlaceSheet
        place={menu}
        onClose={() => setMenu(null)}
        days={board.days}
        stopName={stopName}
        onMove={(place, day) => void moveTo(place, day)}
        onRemove={(place) => void removePlace(place)}
        onEdit={edit}
      />
      <AddPlaceSheet
        open={adding !== null}
        onClose={() => setAdding(null)}
        tripId={trip.id}
        days={board.days}
        stops={route}
        places={places}
        day={adding?.day ?? null}
        onAdd={(place, day) => add(place, day)}
      />
    </Screen>
  );
}

/** "No day": the places still waiting for one, each with its stop. */
function TraySection({
  places,
  onMenu,
  stop,
}: {
  places: readonly BoardPlace[];
  onMenu: ((place: BoardPlace) => void) | undefined;
  stop: (id: string | null) => string;
}) {
  const t = useTranslations('daysPage');
  return (
    <View style={{ gap: 10 }}>
      <Text variant="heading" accessibilityRole="header">
        {t('tray')}
      </Text>
      <PlaceRows places={places} onMenu={onMenu} note={(place) => stop(place.destinationId)} />
    </View>
  );
}
