import {
  destinationImage,
  destinationPlaces,
  estimatePlan,
  formatMoney,
  imageSrc,
  suggestedDestinationsIn,
  suggestPlan,
  usualDays,
  type CurrencyCode,
  type SuggestedDestination,
} from '@globetrot/domain';
import { Image } from 'expo-image';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { PlanPreviewSheet } from '../../components/plan-preview-sheet';
import { PressableScale } from '../../components/pressable-scale';
import { Screen } from '../../components/screen';
import { Card } from '../../components/states';
import { Text } from '../../components/text';
import { webPage } from '../../lib/env';
import { flagEmoji } from '../../lib/flags';
import { useLocale } from '../../lib/i18n';
import { useOwnCurrency } from '../../lib/queries';
import { useTheme } from '../../lib/theme';

/** Ready plans from the domain catalog: each opens its stops and nights, and becomes a trip from there. */
export default function Discover() {
  const t = useTranslations('mobile.discover');
  const { locale } = useLocale();
  const currency = useOwnCurrency(locale);
  const [open, setOpen] = useState<SuggestedDestination | null>(null);
  const [visit] = useState(() => Math.random().toString(36).slice(2, 10));

  return (
    <Screen title={t('title')} tab scroll={false}>
      {/* A list, not a scroll view: each card has a photo, and most are never scrolled to. */}
      <FlatList
        data={suggestedDestinationsIn(locale === 'pt-BR' ? 'pt' : 'en')}
        keyExtractor={(destination) => destination.id}
        initialNumToRender={4}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: 16, paddingBottom: 16 }}
        ListHeaderComponent={
          <Text variant="body" tone="secondary">
            {t('body')}
          </Text>
        }
        renderItem={({ item }) => (
          <PlanCard destination={item} currency={currency} onOpen={() => setOpen(item)} />
        )}
      />
      <PlanPreviewSheet
        destination={open}
        currency={currency}
        visit={visit}
        onClose={() => setOpen(null)}
      />
    </Screen>
  );
}

function PlanCard({
  destination,
  currency,
  onOpen,
}: {
  destination: SuggestedDestination;
  currency: string;
  onOpen: () => void;
}) {
  const t = useTranslations('mobile.discover');
  const theme = useTheme();
  const { locale } = useLocale();
  const pt = locale === 'pt-BR';
  const name = pt ? destination.namePt : destination.name;
  const days = usualDays(destination);
  const plan = suggestPlan({ destination: destination.id, likes: [], days, comfort: 'comfort' });
  const estimate = plan && estimatePlan(plan, null, currency as CurrencyCode);
  const cost = estimate
    ? t('estimateFor', { amount: formatMoney(estimate.middle, locale, { precision: 'whole' }) })
    : null;
  const places = destinationPlaces(destination, pt ? 'pt' : 'en').join(
    destination.stops.length > 1 ? ' → ' : ' · ',
  );
  const image = destinationImage('destination', destination.id);
  return (
    <PressableScale
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={[t('preview', { name }), t('days', { days }), cost]
        .filter(Boolean)
        .join(', ')}
    >
      <Card padded={false}>
        <View
          style={{
            width: '100%',
            aspectRatio: 3 / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.primaryTint,
          }}
        >
          {/* Under the photo: what is there while it loads, or without a connection. */}
          <Text style={{ fontSize: 44, lineHeight: 54 }} maxFontSizeMultiplier={1}>
            {flagEmoji(destination.stops[0]?.countryCode ?? '')}
          </Text>
          {image ? (
            <Image
              source={{ uri: webPage(imageSrc(image, 960)) }}
              contentFit="cover"
              transition={160}
              recyclingKey={image.id}
              style={{ position: 'absolute', inset: 0 }}
            />
          ) : null}
        </View>
        <View style={{ padding: 16, gap: 4 }}>
          <Text variant="heading">{name}</Text>
          <Text variant="body" tone="secondary">
            {places}
          </Text>
          <Text variant="label" style={{ marginTop: 4 }}>
            {t('days', { days })}
          </Text>
          {cost ? <Text variant="label">{cost}</Text> : null}
          {image?.creditRequired ? (
            <Text variant="caption" tone="tertiary" style={{ marginTop: 4 }}>
              {t('credit', { name: image.author, license: image.licence })}
            </Text>
          ) : null}
        </View>
      </Card>
    </PressableScale>
  );
}
