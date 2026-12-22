/**
 * The trip's home. First what a person opens the app for: the cover with the trip's name and when it is, the four
 * tools, and what matters now. On the trip the day itself comes first. Then the stops, what is left until departure,
 * the people and sharing. Everything reads from the saved copy when there is no connection.
 */
import { addDays, imageSrc, toLocalDate } from '@globetrot/domain';
import { formatLocalDate } from '@globetrot/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../components/button';
import { DepartureCard } from '../../components/departure-card';
import { IconButton } from '../../components/icon-button';
import { Group, ListRow } from '../../components/list-row';
import { OnTheRoad, roadDay } from '../../components/on-the-road';
import { Screen } from '../../components/screen';
import { ShareCard } from '../../components/share-card';
import { StartDateField } from '../../components/start-date-field';
import { Card, Failed, OfflineNote, Skeleton } from '../../components/states';
import { StopsCard } from '../../components/stops-card';
import { Text } from '../../components/text';
import { PhaseCard, SavingCard } from '../../components/today-card';
import { TripCover, type CoverPhoto } from '../../components/trip-cover';
import { TripShortcuts } from '../../components/trip-shortcuts';
import { catalogCover } from '../../lib/catalog-cover';
import { useClientConfig } from '../../lib/client-config';
import { webPage } from '../../lib/env';
import { useLocale } from '../../lib/i18n';
import {
  useCurrentTrip,
  useDayPlaces,
  useDestinations,
  useHabit,
  useTripPhotos,
} from '../../lib/queries';
import { useSession } from '../../lib/session';
import { countdownToday, useToday } from '../../lib/today';
import { useAction } from '../../lib/use-action';

export default function TripHome() {
  const { trip, loading, error, refetch } = useCurrentTrip();
  if (loading) {
    return (
      <Screen tab>
        <Skeleton height={204} />
        <Skeleton height={72} />
        <Skeleton height={200} />
      </Screen>
    );
  }
  if (trip) return <Trip key={trip.id} trip={trip} stale={error !== null} refetch={refetch} />;
  return (
    <Screen tab onRefresh={refetch}>
      {error ? <Failed onRetry={() => void refetch()} /> : <NoTrip />}
    </Screen>
  );
}

function NoTrip() {
  const t = useTranslations('mobile.trip');
  const tabs = useTranslations('mobile.tabs');
  return (
    <View style={{ gap: 12, marginTop: 24 }}>
      <Text variant="display">{t('empty')}</Text>
      <Text variant="body" tone="secondary">
        {t('emptyBody')}
      </Text>
      <Button label={t('create')} onPress={() => router.push('/trips')} />
      <Button
        label={tabs('discover')}
        icon="discover"
        variant="secondary"
        onPress={() => router.navigate('/(tabs)/discover')}
      />
    </View>
  );
}

type CurrentTrip = NonNullable<ReturnType<typeof useCurrentTrip>['trip']>;

function Trip({
  trip,
  stale,
  refetch,
}: {
  trip: CurrentTrip;
  stale: boolean;
  refetch: () => Promise<unknown>;
}) {
  const t = useTranslations('mobile.trip');
  const th = useTranslations('mobile.home');
  const tt = useTranslations('todayPage');
  const tw = useTranslations('workspace');
  const tm = useTranslations('tripMembers');
  const imagery = useTranslations('imagery');
  const { locale } = useLocale();
  const { features } = useClientConfig();
  const queryClient = useQueryClient();
  const today = useToday();
  const stops = useDestinations(trip.id);
  const places = useDayPlaces(trip.id);
  const habit = useHabit(trip.id);
  const photos = useTripPhotos(trip.id, stops.data, locale);

  const archived = trip.status === 'archived';
  const canEdit = trip.role !== 'viewer' && !archived;
  const owner = trip.role === 'owner';
  const start = trip.startDate ? toLocalDate(trip.startDate.slice(0, 10)) : null;
  const countdown = countdownToday(start, stops.data, habit.data?.countdown, today);
  const phase = countdown?.phase ?? null;
  const road = roadDay(start, stops.data ?? [], today);
  const before = phase !== 'travelling' && phase !== 'back';

  const date = (value: string) =>
    formatLocalDate(value, locale, { day: 'numeric', month: 'short' });
  const nights = (stops.data ?? []).reduce((sum, stop) => sum + stop.nights, 0);
  const range = start
    ? nights > 0
      ? tw('dates', { start: date(start), end: date(addDays(start, nights)) })
      : formatLocalDate(start, locale)
    : null;
  const when = road
    ? tt('road.day', { day: road.current.index, total: road.total })
    : phase === 'travelling'
      ? tt('travelling')
      : start && before && countdown?.daysLeft != null
        ? tt('daysLeft', { count: countdown.daysLeft })
        : (range ?? tw('noDates'));

  // Our own photo steps in once the service has answered with none, so one photo never replaces another on the screen.
  const own = photos.isFetched && !photos.data?.cover ? catalogCover(stops.data) : null;
  const cover: CoverPhoto | null =
    photos.data?.cover ??
    (own && {
      url: webPage(imageSrc(own, 960)),
      alt: imagery(`alt.${own.id}` as 'alt.destination-japan'),
      color: null,
      credit: own.author,
      source: 'wikimedia',
      pageUrl: own.sourceUrl,
      license: own.licence,
    });

  const refresh = () =>
    Promise.all([
      refetch(),
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[1] === trip.id }),
    ]);

  return (
    <Screen tab onRefresh={refresh}>
      {stale ? <OfflineNote onRetry={() => void refresh()} /> : null}
      <TripCover
        title={trip.title}
        when={when}
        detail={when === range ? null : range}
        photo={cover}
        compact={road !== null}
        onOpenTrips={() => router.push('/trips')}
        action={
          features.pip ? (
            <IconButton
              icon="pip"
              variant="floating"
              label={th('pip')}
              onPress={() => router.push('/pip')}
            />
          ) : null
        }
      />
      {road ? (
        <OnTheRoad
          startDate={start}
          stops={stops.data ?? []}
          places={places.data}
          pip={features.pip}
          today={today}
        />
      ) : null}
      <TripShortcuts />
      {archived ? <ArchivedCard trip={trip} /> : null}
      {!start && canEdit ? (
        <Card>
          <Text variant="heading" accessibilityRole="header">
            {tt('noDate')}
          </Text>
          <StartDateField tripId={trip.id} startDate={null} />
        </Card>
      ) : null}
      {before && !archived ? <SavingCard tripId={trip.id} /> : null}
      {countdown ? <PhaseCard tripId={trip.id} countdown={countdown} canEdit={canEdit} /> : null}
      <StopsCard stops={stops} canEdit={canEdit} />
      {start && before ? <DepartureCard tripId={trip.id} canEdit={canEdit} owner={owner} /> : null}
      <Group>
        <ListRow
          icon="people"
          title={tm('title')}
          detail={owner ? th('peopleBody') : null}
          onPress={() => router.push('/people' as '/trips')}
        />
        <ListRow icon="trip" title={t('allTrips')} onPress={() => router.push('/trips')} />
      </Group>
      {owner && !archived ? <ShareCard tripId={trip.id} title={trip.title} /> : null}
      {trip.role === 'viewer' ? (
        <Text variant="caption" tone="secondary">
          {th('viewer')}
        </Text>
      ) : null}
    </Screen>
  );
}

/** An archived trip stays readable; its owner can bring it back (that takes one of the plan's active trips). */
function ArchivedCard({ trip }: { trip: CurrentTrip }) {
  const t = useTranslations('tripHub');
  const { api } = useSession();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const restore = async () => {
    const { ok } = await run('restore', () =>
      api.PATCH('/v1/trips/{id}', {
        params: { path: { id: trip.id } },
        body: { status: 'active' },
      }),
    );
    if (ok) await queryClient.invalidateQueries({ queryKey: ['trips'] });
  };
  return (
    <Card>
      <Text variant="body">{t('archivedNote')}</Text>
      {trip.role === 'owner' ? (
        <Button
          label={t('restore')}
          icon="undo"
          variant="secondary"
          busy={busy === 'restore'}
          onPress={() => void restore()}
        />
      ) : null}
    </Card>
  );
}
