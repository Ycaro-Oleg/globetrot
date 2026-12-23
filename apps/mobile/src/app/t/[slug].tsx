/**
 * A trip someone shared (`/t/{slug}`, ADR-0028), readable without an account: the route, the month, whether they can
 * go and, when shared, the places of each day. "Copy this itinerary" makes it a trip of the person's own; signed
 * out, the link waits through the sign-up. Same data and strings (`sharedTrip`) as the web's page.
 */
import { formatMoney, fromDecimal } from '@globetrot/domain';
import { formatYearMonth } from '@globetrot/i18n';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../components/button';
import { IconButton } from '../../components/icon-button';
import { RouteSketch } from '../../components/route-sketch';
import { Screen } from '../../components/screen';
import { useSnackbar } from '../../components/snackbar';
import { Card, Failed, Skeleton } from '../../components/states';
import { Text } from '../../components/text';
import { flagEmoji } from '../../lib/flags';
import { useLocale } from '../../lib/i18n';
import { leaveLink, useOpenTrip } from '../../lib/open-trip';
import { isLinkId, savePendingLink, sharedPath } from '../../lib/pending-link';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { useAction } from '../../lib/use-action';

/** A search the phone opens in its maps app, for the place in its city (the web's `directionsUrl`). */
const mapsUrl = (place: string, stop: string | null) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop ? `${place}, ${stop}` : place)}`;

export default function SharedTrip() {
  const t = useTranslations('sharedTrip');
  const tm = useTranslations('mobile.shared');
  const { locale } = useLocale();
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const { status, api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const openTrip = useOpenTrip();
  // One key per visit: a double tap or a retry finds the same copy, and a later visit can make another.
  const [visit] = useState(() => Math.random().toString(36).slice(2, 12).padEnd(8, '0'));
  const wellFormed = isLinkId(slug);

  const shared = useQuery({
    queryKey: ['shared', slug],
    enabled: wellFormed,
    queryFn: async () => {
      const { data, response } = await api.GET('/v1/shared/{slug}', { params: { path: { slug } } });
      if (data) return data;
      if (response.status === 404) return null;
      throw new Error('shared');
    },
  });
  const trip = wellFormed ? shared.data : null;

  const copy = async () => {
    if (status !== 'signedIn') {
      await savePendingLink(sharedPath(slug));
      router.push('/sign-up');
      return;
    }
    const result = await run('copy', () =>
      api.POST('/v1/trips/from-share', {
        body: { slug },
        headers: { 'Idempotency-Key': `share-${visit}` },
      }),
    );
    if (!result.ok || !result.data) return;
    show({ message: tm('copied') });
    await openTrip(result.data.id);
  };

  if (trip === null) {
    return (
      <Screen
        title={tm('title')}
        onBack={leaveLink}
        footer={<Button label={tm('home')} onPress={() => router.replace('/')} />}
      >
        <Text variant="display">{tm('notFoundTitle')}</Text>
        <Text variant="body" tone="secondary">
          {tm('notFound')}
        </Text>
      </Screen>
    );
  }
  if (!trip) {
    return (
      <Screen title={tm('title')} onBack={leaveLink}>
        {shared.isPending ? (
          <>
            <Skeleton height={72} />
            <Skeleton height={168} />
            <Skeleton height={220} />
          </>
        ) : (
          <Failed onRetry={() => void shared.refetch()} />
        )}
      </Screen>
    );
  }

  const amount = (value: { amount: string; currency: string }) =>
    formatMoney(fromDecimal(value.amount, value.currency as never), locale, { precision: 'whole' });
  const percent = Math.round(trip.savings.progressBasisPoints / 100);

  return (
    <Screen
      title={tm('title')}
      onBack={leaveLink}
      onRefresh={() => shared.refetch()}
      footer={<Button label={t('copyCta')} busy={busy === 'copy'} onPress={() => void copy()} />}
    >
      <View style={{ gap: 6 }}>
        <Text variant="display">{trip.title}</Text>
        <Text variant="body" tone="secondary">
          {t('meta', {
            month: trip.startMonth ? formatYearMonth(trip.startMonth, locale) : t('noDate'),
            nights: trip.totalNights,
            stops: trip.stops.length,
          })}
        </Text>
      </View>

      {trip.stops.length > 0 ? (
        <>
          <RouteSketch stops={trip.stops} label={t('mapLabel')} />
          <Card>
            <Text variant="heading" accessibilityRole="header">
              {t('routeLabel')}
            </Text>
            {trip.stops.map((stop, i) => (
              <Numbered
                key={`${stop.name}-${i}`}
                number={i + 1}
                title={stop.countryCode ? `${stop.name} ${flagEmoji(stop.countryCode)}` : stop.name}
                spoken={stop.name}
                detail={t('nights', { count: stop.nights })}
              />
            ))}
          </Card>
        </>
      ) : null}

      {trip.savings.status !== 'no-costs' ? (
        <Card>
          <Text variant="label" tone="secondary" accessibilityRole="header">
            {t('answerTitle')}
          </Text>
          <Text variant="heading">
            {trip.savings.status === 'fully-saved'
              ? t('saved')
              : trip.savings.readyMonth
                ? t('ready', { month: formatYearMonth(trip.savings.readyMonth, locale) })
                : t('noPlan')}
          </Text>
          <Progress percent={percent} label={t('progress', { percent })} />
          <Text variant="caption" tone="secondary">
            {trip.amounts
              ? t('amounts', {
                  saved: amount(trip.amounts.saved),
                  total: amount(trip.amounts.total),
                  monthly: amount(trip.amounts.monthly),
                })
              : t('progress', { percent })}
          </Text>
        </Card>
      ) : null}

      {trip.days?.length ? (
        <>
          <Text variant="heading" accessibilityRole="header">
            {t('daysTitle')}
          </Text>
          {trip.days.map(({ day, places }) => (
            <Card key={day}>
              <Text variant="bodyStrong" accessibilityRole="header">
                {places[0]?.stop ? t('dayIn', { day, stop: places[0].stop }) : t('day', { day })}
              </Text>
              {places.map((place, i) => (
                <Numbered
                  key={`${place.name}-${i}`}
                  number={i + 1}
                  title={place.name}
                  detail={t('minutes', { minutes: place.minutes })}
                  trailing={
                    <IconButton
                      icon="pin"
                      variant="plain"
                      label={tm('openMap', { place: place.name })}
                      onPress={() =>
                        void Linking.openURL(mapsUrl(place.name, place.stop)).catch(() => undefined)
                      }
                    />
                  }
                />
              ))}
            </Card>
          ))}
        </>
      ) : null}

      <View style={{ gap: 6, marginTop: 4 }}>
        <Text variant="heading" accessibilityRole="header">
          {t('ctaTitle')}
        </Text>
        <Text variant="body" tone="secondary">
          {t(trip.days ? 'copyBody' : 'copyBodyRoute')}
        </Text>
        <Text variant="caption" tone="secondary" style={{ marginTop: 6 }}>
          {t('note')}
        </Text>
      </View>
    </Screen>
  );
}

function Numbered({
  number,
  title,
  spoken,
  detail,
  trailing,
}: {
  number: number;
  title: string;
  /** What a screen reader says in place of a title with a flag in it. */
  spoken?: string;
  detail: string;
  trailing?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
      <View
        style={{
          minWidth: 28,
          minHeight: 28,
          paddingHorizontal: 4,
          borderRadius: 99,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.primaryTint,
        }}
      >
        <Text variant="label" maxFontSizeMultiplier={1.4}>
          {number}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" accessibilityLabel={spoken}>
          {title}
        </Text>
        <Text variant="caption" tone="secondary">
          {detail}
        </Text>
      </View>
      {trailing}
    </View>
  );
}

function Progress({ percent, label }: { percent: number; label: string }) {
  const theme = useTheme();
  const now = Math.max(0, Math.min(100, percent));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now }}
      style={{
        height: 8,
        borderRadius: 4,
        overflow: 'hidden',
        backgroundColor: theme.color.track,
      }}
    >
      <View style={{ width: `${now}%`, height: 8, backgroundColor: theme.color.savings }} />
    </View>
  );
}
