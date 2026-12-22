/**
 * Using a trip pass bought in the store, or earned by inviting a friend, on one of the person's own trips (the web's
 * trip page does the same in `pass-card.tsx`). The pass waits on the account until then, so closing this loses nothing.
 */
import { TRIP_PASS } from '@globetrot/domain';
import { useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useBilling, useTrips } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { Group, ListRow } from './list-row';
import { Sheet } from './sheet';
import { useSnackbar } from './snackbar';
import { Failed, Skeleton } from './states';
import { Text } from './text';

export function PassSheet({
  open,
  onClose,
}: {
  open: boolean;
  /** `used` is false when the person decided to do it later. */
  onClose: (used: boolean) => void;
}) {
  const t = useTranslations('mobile.passes');
  return (
    <Sheet open={open} onClose={() => onClose(false)} title={t('choose')}>
      <TripChoice onClose={onClose} />
    </Sheet>
  );
}

function TripChoice({ onClose }: { onClose: (used: boolean) => void }) {
  const t = useTranslations('mobile.passes');
  const tp = useTranslations('tripPass');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const trips = useTrips();
  const billing = useBilling();
  const passed = new Set((billing.data?.passes ?? []).map((pass) => pass.tripId));
  const list = (trips.data ?? []).filter(
    (trip) => trip.role === 'owner' && trip.status !== 'archived' && !passed.has(trip.id),
  );
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(`${iso}T00:00:00Z`),
    );

  const use = async (id: string) => {
    if (busy) return;
    const result = await run(
      id,
      () => api.POST('/v1/trips/{id}/pass/redeem', { params: { path: { id } } }),
      { quiet: true },
    );
    if (result.ok) {
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
      onClose(true);
      show({ message: tp('freeUsed') });
      return;
    }
    // The sheet covers the snackbar: it closes first, and the pass is still there to try again.
    onClose(false);
    show({ message: result.code === 'NOT_FOUND' ? t('gone') : tp('failed') });
    void queryClient.invalidateQueries({ queryKey: ['billing'] });
  };

  if (trips.isPending) return <Skeleton height={112} />;
  if (trips.isError && !trips.data) return <Failed onRetry={() => void trips.refetch()} />;
  if (list.length === 0)
    return (
      <>
        <Text variant="body" tone="secondary">
          {t('noTrips')}
        </Text>
        <Button label={t('later')} variant="secondary" onPress={() => onClose(false)} />
      </>
    );
  return (
    <>
      <Text variant="body" tone="secondary">
        {t('body', { days: TRIP_PASS.daysAfterTrip })}
      </Text>
      <Group>
        {list.map((trip) => (
          <ListRow
            key={trip.id}
            icon="trip"
            title={trip.title}
            detail={trip.startDate ? date(trip.startDate) : t('noDate')}
            trailing={busy === trip.id ? <ActivityIndicator color={theme.color.text} /> : undefined}
            onPress={() => void use(trip.id)}
          />
        ))}
      </Group>
      <Button label={t('later')} variant="ghost" onPress={() => onClose(false)} />
    </>
  );
}
