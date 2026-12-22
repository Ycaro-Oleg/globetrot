import { formatLocalDate } from '@globetrot/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { Icon } from '../components/icon';
import { IconButton } from '../components/icon-button';
import { Group, ListRow } from '../components/list-row';
import { PressableScale } from '../components/pressable-scale';
import { FieldError, Screen } from '../components/screen';
import { Segmented } from '../components/segmented';
import { Sheet } from '../components/sheet';
import { useSnackbar } from '../components/snackbar';
import { Failed, OfflineNote, Skeleton } from '../components/states';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { answersKey, CURRENT_TRIP_KEY } from '../lib/funnel';
import { useLocale } from '../lib/i18n';
import { useOpenTrip } from '../lib/open-trip';
import { useCurrentTrip, useOwnCurrency, useTrips } from '../lib/queries';
import { useSession } from '../lib/session';
import { writeJson } from '../lib/storage';
import { useTheme } from '../lib/theme';
import { useAction, type ActionResult } from '../lib/use-action';

type Trip = NonNullable<ReturnType<typeof useTrips>['data']>[number];
type Filter = 'all' | 'active' | 'archived';
/** One sheet for everything, so going from the menu to a form does not close one and open another. */
type Open =
  { kind: 'create'; visit: string } | { kind: 'menu' | 'rename' | 'delete'; trip: Trip } | null;

/** The refusals `useAction` answers by opening the offer: the sheet must not stay in front of it. */
const wentToOffer = (result: ActionResult<unknown>) =>
  !result.ok && (result.code === 'TRIP_LIMIT_REACHED' || result.code === 'PLAN_REQUIRED');

export default function Trips() {
  const t = useTranslations('mobile.trips');
  const tw = useTranslations('tripWorkspace');
  const th = useTranslations('tripHub');
  const tc = useTranslations('mobile.common');
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const openTrip = useOpenTrip();
  const currency = useOwnCurrency(locale);
  const trips = useTrips(true);
  const { trip: current } = useCurrentTrip();
  const [filter, setFilter] = useState<Filter>('active');
  const [open, setOpen] = useState<Open>(null);
  const [name, setName] = useState('');
  // Said inside the sheet: a snackbar would be under it.
  const [error, setError] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['trips'] });
  const close = () => {
    setOpen(null);
    setError(null);
  };
  const openSheet = (next: Open, value = '') => {
    setName(value);
    setError(null);
    setOpen(next);
  };
  /** Shows a saved trip at once; the list is read again behind it. */
  const put = (trip: Trip) => {
    queryClient.setQueryData<Trip[]>(['trips', true], (list) =>
      list?.map((item) => (item.id === trip.id ? trip : item)),
    );
    void refresh();
  };
  /** Which trip the app opens on, without leaving this screen. */
  const setCurrent = async (id: string | null) => {
    await writeJson(CURRENT_TRIP_KEY, id);
    queryClient.setQueryData(['current-trip-id'], id);
  };
  const failed = (result: ActionResult<unknown>) => {
    if (wentToOffer(result)) return close();
    if (!result.ok) setError(tc(result.code ? 'error' : 'offline'));
  };

  const create = async (visit: string) => {
    setError(null);
    const body = { title: name.trim(), currency };
    const result = await run(
      'create',
      () =>
        api.POST('/v1/trips', {
          body,
          // The same trip when the answer got lost and the person taps again.
          headers: { 'Idempotency-Key': answersKey({ ...body, visit }) },
        }),
      { quiet: true },
    );
    if (!result.ok || !result.data) return failed(result);
    close();
    await openTrip(result.data.id);
  };
  const rename = async (trip: Trip) => {
    setError(null);
    const result = await run(
      'rename',
      () =>
        api.PATCH('/v1/trips/{id}', {
          params: { path: { id: trip.id } },
          body: { title: name.trim() },
        }),
      { quiet: true },
    );
    if (!result.ok || !result.data) return failed(result);
    put(result.data);
    close();
    show({ message: t('renamed') });
  };
  const unarchive = async (trip: Trip, makeCurrent = false) => {
    close();
    const result = await run('unarchive', () =>
      api.PATCH('/v1/trips/{id}', {
        params: { path: { id: trip.id } },
        body: { status: 'active' },
      }),
    );
    if (!result.ok || !result.data) return;
    put(result.data);
    if (makeCurrent) await setCurrent(trip.id);
    show({ message: t('unarchived', { title: trip.title }) });
  };
  const archive = async (trip: Trip) => {
    close();
    const result = await run('archive', () =>
      api.POST('/v1/trips/{id}/archive', { params: { path: { id: trip.id } } }),
    );
    if (!result.ok || !result.data) return;
    const wasCurrent = current?.id === trip.id;
    put(result.data);
    // The app opens on another trip from now on.
    if (wasCurrent) await setCurrent(null);
    show({
      message: tw('archivedMessage', { title: trip.title }),
      action: { label: tw('undo'), onPress: () => void unarchive(trip, wasCurrent) },
    });
  };
  const remove = async (trip: Trip) => {
    setError(null);
    const result = await run(
      'delete',
      () => api.DELETE('/v1/trips/{id}', { params: { path: { id: trip.id } } }),
      { quiet: true },
    );
    if (!result.ok) return failed(result);
    if (current?.id === trip.id) await setCurrent(null);
    queryClient.setQueryData<Trip[]>(['trips', true], (list) =>
      list?.filter((item) => item.id !== trip.id),
    );
    void refresh();
    close();
    show({ message: tw('deletedMessage') });
  };

  const all = trips.data ?? [];
  const list = all.filter(
    (trip) => filter === 'all' || (trip.status === 'archived') === (filter === 'archived'),
  );
  const unreachable = trips.error !== null || trips.fetchStatus === 'paused';
  const title =
    open === null
      ? ''
      : open.kind === 'create'
        ? t('create')
        : open.kind === 'rename'
          ? th('rename')
          : open.kind === 'delete'
            ? tw('deleteTitle', { title: open.trip.title })
            : open.trip.title;

  return (
    <Screen
      title={t('title')}
      onRefresh={refresh}
      footer={
        trips.data ? (
          <Button
            label={t('create')}
            icon="add"
            onPress={() =>
              openSheet({ kind: 'create', visit: Math.random().toString(36).slice(2, 10) })
            }
          />
        ) : undefined
      }
    >
      <Segmented
        label={tw('filterLabel')}
        value={filter}
        onChange={setFilter}
        options={(['active', 'archived', 'all'] as const).map((value) => ({
          value,
          label: t(`filters.${value}`),
        }))}
      />
      {trips.data ? (
        <>
          {unreachable ? <OfflineNote onRetry={() => void trips.refetch()} /> : null}
          {list.length > 0 ? (
            <Group>
              {list.map((trip) => (
                <TripRow
                  key={trip.id}
                  trip={trip}
                  current={trip.id === current?.id}
                  busy={busy !== null}
                  onOpen={() => void openTrip(trip.id)}
                  onMore={() => openSheet({ kind: 'menu', trip })}
                />
              ))}
            </Group>
          ) : (
            <View style={{ gap: 6, paddingVertical: 16 }}>
              <Text variant="heading">
                {tw(all.length === 0 ? 'emptyTitle' : 'filterEmptyTitle')}
              </Text>
              {all.length === 0 ? (
                <>
                  <Text variant="body" tone="secondary">
                    {tw('emptyDescription')}
                  </Text>
                  <Button
                    label={t('readyPlan')}
                    variant="secondary"
                    icon="discover"
                    onPress={() => router.navigate('/(tabs)/discover')}
                  />
                </>
              ) : null}
            </View>
          )}
        </>
      ) : unreachable ? (
        <Failed onRetry={() => void trips.refetch()} />
      ) : (
        <>
          <Skeleton height={72} />
          <Skeleton height={72} />
        </>
      )}

      <Sheet
        open={open !== null}
        onClose={close}
        title={title}
        footer={
          open?.kind === 'create' ? (
            <Button
              label={t('create')}
              onPress={() => void create(open.visit)}
              busy={busy === 'create'}
              disabled={!name.trim()}
            />
          ) : open?.kind === 'rename' ? (
            <Button
              label={th('saveName')}
              onPress={() => void rename(open.trip)}
              busy={busy === 'rename'}
              disabled={!name.trim() || name.trim() === open.trip.title}
            />
          ) : open?.kind === 'delete' ? (
            <View style={{ gap: 8 }}>
              <Button
                label={tw('deleteConfirm')}
                onPress={() => void remove(open.trip)}
                busy={busy === 'delete'}
              />
              <Button label={tw('deleteCancel')} variant="secondary" onPress={close} />
            </View>
          ) : undefined
        }
      >
        {open?.kind === 'create' || open?.kind === 'rename' ? (
          <>
            <TextField
              label={t('titleLabel')}
              value={name}
              onChangeText={setName}
              maxLength={120}
              autoFocus
              placeholder={t('namePlaceholder')}
            />
            {open.kind === 'create' ? (
              <Text variant="caption" tone="secondary">
                {`${tw('currency')}: ${currency}`}
              </Text>
            ) : null}
          </>
        ) : null}
        {open?.kind === 'delete' ? (
          <Text variant="body" tone="secondary">
            {tw('deleteBody')}
          </Text>
        ) : null}
        {open?.kind === 'menu' ? (
          <Group>
            <ListRow
              title={th('rename')}
              onPress={() => openSheet({ kind: 'rename', trip: open.trip }, open.trip.title)}
            />
            {open.trip.role !== 'owner' ? null : open.trip.status === 'archived' ? (
              <ListRow title={t('unarchive')} onPress={() => void unarchive(open.trip)} />
            ) : (
              <ListRow
                title={t('archive')}
                detail={t('archiveDetail')}
                onPress={() => void archive(open.trip)}
              />
            )}
            {/* Only an archived trip can be deleted (business rules, "Trips"). */}
            {open.trip.role === 'owner' && open.trip.status === 'archived' ? (
              <ListRow
                danger
                title={tw('deleteForever')}
                onPress={() => openSheet({ kind: 'delete', trip: open.trip })}
              />
            ) : null}
          </Group>
        ) : null}
        <FieldError message={error} />
      </Sheet>
    </Screen>
  );
}

/** A trip: tap to open it; the button beside it has what can be done with it. Two targets, never one in the other. */
function TripRow({
  trip,
  current,
  busy,
  onOpen,
  onMore,
}: {
  trip: Trip;
  current: boolean;
  busy: boolean;
  onOpen: () => void;
  onMore: () => void;
}) {
  const t = useTranslations('mobile.trips');
  const tw = useTranslations('tripWorkspace');
  const theme = useTheme();
  const { locale } = useLocale();
  const detail = [
    current ? tw('current') : null,
    trip.status === 'active' ? null : tw(`status.${trip.status}`),
    trip.startDate ? formatLocalDate(trip.startDate.slice(0, 10), locale) : tw('dateNotSet'),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 4 }}>
      <PressableScale
        onPress={onOpen}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`${trip.title}, ${detail}`}
        containerStyle={{ flex: 1 }}
        style={{
          minHeight: 72,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingLeft: 16,
          paddingVertical: 12,
        }}
      >
        <Icon
          name={current ? 'check' : 'trip'}
          color={current ? theme.color.text : theme.color.textSecondary}
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{trip.title}</Text>
          <Text variant="caption" tone="secondary">
            {detail}
          </Text>
        </View>
      </PressableScale>
      {trip.role === 'viewer' ? null : (
        <IconButton
          icon="more"
          variant="plain"
          label={t('more', { title: trip.title })}
          onPress={onMore}
          disabled={busy}
        />
      )}
    </View>
  );
}
