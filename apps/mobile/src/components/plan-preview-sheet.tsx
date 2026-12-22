/** A ready plan before it becomes a trip: its photo, how long, how, the stops with their nights and the estimate. */
import {
  destinationImage,
  estimatePlan,
  formatMoney,
  imageSrc,
  SUGGEST_COMFORTS,
  SUGGEST_MAX_DAYS,
  SUGGEST_MIN_DAYS,
  suggestPlan,
  usualDays,
  type CurrencyCode,
  type SuggestComfort,
  type SuggestedDestination,
} from '@globetrot/domain';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { webPage } from '../lib/env';
import { flagEmoji } from '../lib/flags';
import { answersKey } from '../lib/funnel';
import { useLocale } from '../lib/i18n';
import { useOpenTrip } from '../lib/open-trip';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { PressableScale } from './pressable-scale';
import { FieldError } from './screen';
import { Segmented } from './segmented';
import { Sheet } from './sheet';
import { Text } from './text';

export function PlanPreviewSheet({
  destination,
  currency,
  visit,
  onClose,
}: {
  /** The plan being looked at; null keeps the sheet closed. */
  destination: SuggestedDestination | null;
  currency: string;
  /** One value per visit: a double tap finds the same trip, a later visit can make another. */
  visit: string;
  onClose: () => void;
}) {
  const { locale } = useLocale();
  const name = destination ? (locale === 'pt-BR' ? destination.namePt : destination.name) : '';
  return (
    <Sheet open={destination !== null} onClose={onClose} title={name}>
      {destination ? (
        <Preview
          key={destination.id}
          destination={destination}
          currency={currency}
          visit={visit}
          onClose={onClose}
        />
      ) : null}
    </Sheet>
  );
}

function Preview({
  destination,
  currency,
  visit,
  onClose,
}: {
  destination: SuggestedDestination;
  currency: string;
  visit: string;
  onClose: () => void;
}) {
  const t = useTranslations('mobile.discover');
  const tc = useTranslations('mobile.common');
  const ts = useTranslations('landing.suggest');
  const tt = useTranslations('trip');
  const imagery = useTranslations('imagery');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const { busy, run } = useAction();
  const openTrip = useOpenTrip();
  const usual = usualDays(destination);
  const [days, setDays] = useState(usual);
  const [comfort, setComfort] = useState<SuggestComfort>('comfort');
  const [error, setError] = useState<string | null>(null);
  const pt = locale === 'pt-BR';
  const image = destinationImage('destination', destination.id);
  const plan = suggestPlan({ destination: destination.id, likes: [], days, comfort });
  // The same estimate the new trip starts with, in the person's currency.
  const estimate = plan && estimatePlan(plan, null, currency as CurrencyCode);
  const lengths = [...new Set([usual, 7, 10, 14])]
    .filter((n) => n >= SUGGEST_MIN_DAYS && n <= SUGGEST_MAX_DAYS)
    .sort((a, b) => a - b);

  const use = async () => {
    setError(null);
    const body = {
      destination: destination.id as 'japan',
      likes: [],
      days,
      comfort,
      currency,
      estimateLabel: tc('estimate'),
      locale,
    };
    const result = await run(
      'use',
      () =>
        api.POST('/v1/trips/from-suggestion', {
          body,
          headers: { 'Idempotency-Key': answersKey({ ...body, visit }) },
        }),
      { quiet: true },
    );
    if (result.ok && result.data) {
      onClose();
      return openTrip(result.data.id);
    }
    // A plan's limit opened the offer: the sheet must not stay in front of it.
    if (!result.ok && (result.code === 'TRIP_LIMIT_REACHED' || result.code === 'PLAN_REQUIRED'))
      return onClose();
    setError(tc(!result.ok && !result.code ? 'offline' : 'error'));
  };

  return (
    <>
      {image ? (
        <View style={{ gap: 4 }}>
          <Image
            source={{ uri: webPage(imageSrc(image, 960)) }}
            contentFit="cover"
            transition={160}
            accessibilityLabel={imagery(`alt.${image.id}` as 'alt.destination-japan')}
            style={{
              width: '100%',
              aspectRatio: 3 / 2,
              borderRadius: 16,
              backgroundColor: theme.color.primaryTint,
            }}
          />
          <PressableScale
            accessibilityRole="link"
            onPress={() => void WebBrowser.openBrowserAsync(image.sourceUrl).catch(() => undefined)}
            style={{ minHeight: 48, justifyContent: 'center' }}
          >
            <Text variant="caption" tone="secondary" style={{ textDecorationLine: 'underline' }}>
              {t('credit', { name: image.author, license: image.licence })}
            </Text>
          </PressableScale>
        </View>
      ) : null}
      <Segmented
        label={ts('daysLabel')}
        value={String(days)}
        onChange={(next) => setDays(Number(next))}
        options={lengths.map((n) => ({ value: String(n), label: t('days', { days: n }) }))}
      />
      <Segmented
        label={ts('comfortLabel')}
        value={comfort}
        onChange={setComfort}
        options={SUGGEST_COMFORTS.map((value) => ({ value, label: ts(`comfort.${value}`) }))}
      />
      {estimate ? (
        <Text variant="bodyStrong" accessibilityLiveRegion="polite">
          {t('estimateFor', {
            amount: formatMoney(estimate.middle, locale, { precision: 'whole' }),
          })}
        </Text>
      ) : null}
      <View>
        <Text variant="heading" accessibilityRole="header" style={{ marginBottom: 4 }}>
          {t('stops')}
        </Text>
        {plan?.stops.map(({ stop, nights, experiences }, i) => (
          <View
            key={stop.name}
            style={{
              flexDirection: 'row',
              gap: 12,
              paddingVertical: 10,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: theme.color.hairline,
            }}
          >
            <Text accessibilityElementsHidden importantForAccessibility="no">
              {flagEmoji(stop.countryCode)}
            </Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{pt ? stop.namePt : stop.name}</Text>
              <Text variant="caption" tone="secondary">
                {tt('nights', { count: nights })}
                {experiences.length > 0 ? ` · ${t('places', { count: experiences.length })}` : ''}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <FieldError message={error} />
      <Button label={t('use')} onPress={() => void use()} busy={busy !== null} />
    </>
  );
}
