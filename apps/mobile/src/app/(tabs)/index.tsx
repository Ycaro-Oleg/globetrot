import { router } from 'expo-router';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../components/button';
import { Screen } from '../../components/screen';
import { Card, Failed, Loading } from '../../components/states';
import { DepartureCard } from '../../components/departure-card';
import { ShareCard } from '../../components/share-card';
import { TodayCard } from '../../components/today-card';
import { Text } from '../../components/text';
import { useClientConfig } from '../../lib/client-config';
import { useCurrentTrip, useDestinations } from '../../lib/queries';
import { useTheme } from '../../lib/theme';

function daysUntil(date: string): number {
  const start = Date.parse(`${date}T00:00:00Z`);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((start - today) / 86_400_000));
}

/** The trip home: the current trip, its stops in order and the way to the others. The map board lands in #238. */
export default function TripHome() {
  const t = useTranslations('mobile.trip');
  const config = useClientConfig();
  const tb = useTranslations('mobile.board');
  const td = useTranslations('daysPage');
  const tbud = useTranslations('mobile.budget');
  const tl = useTranslations('mobile.lists');
  const theme = useTheme();
  const { trip, loading, error, refetch } = useCurrentTrip();
  const stops = useDestinations(trip?.id ?? null);
  if (loading) return <Loading />;
  return (
    <Screen>
      {error ? <Failed onRetry={() => void refetch()} /> : null}
      {!trip && !error ? (
        <View style={{ gap: 12, marginTop: 24 }}>
          <Text variant="display">{t('empty')}</Text>
          <Text variant="body" tone="secondary">
            {t('emptyBody')}
          </Text>
          <Button label={t('create')} onPress={() => router.push('/trips')} />
          <Button
            label={t('allTrips')}
            variant="ghost"
            onPress={() => router.push('/(tabs)/discover')}
          />
        </View>
      ) : null}
      {trip ? (
        <>
          <View style={{ gap: 6, marginTop: 8 }}>
            <Text variant="caption" tone="secondary">
              {trip.startDate ? t('startsIn', { days: daysUntil(trip.startDate) }) : t('noDate')}
            </Text>
            <Text variant="display">{trip.title}</Text>
          </View>
          <Card>
            <Text variant="label" tone="secondary">
              {t('stops', { count: stops.data?.length ?? 0 })}
            </Text>
            {(stops.data ?? []).map((stop, i) => (
              <View
                key={stop.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}
              >
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: i === 0 ? theme.color.cta : theme.color.nested,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text variant="caption" tone={i === 0 ? 'onCta' : 'primary'}>
                    {i + 1}
                  </Text>
                </View>
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {stop.name}
                </Text>
              </View>
            ))}
          </Card>
          <TodayCard tripId={trip.id} />
          <DepartureCard tripId={trip.id} />
          <ShareCard tripId={trip.id} title={trip.title} />
          {config.features.pip ? (
            <Button label="Pip" variant="secondary" onPress={() => router.push('/pip')} />
          ) : null}
          <Button label={tl('title')} variant="secondary" onPress={() => router.push('/lists')} />
          <Button
            label={tbud('title')}
            variant="secondary"
            onPress={() => router.push('/budget')}
          />
          <Button label={td('title')} variant="secondary" onPress={() => router.push('/days')} />
          <Button label={tb('openMap')} onPress={() => router.push('/board')} />
          <Button label={t('allTrips')} variant="secondary" onPress={() => router.push('/trips')} />
        </>
      ) : null}
    </Screen>
  );
}
