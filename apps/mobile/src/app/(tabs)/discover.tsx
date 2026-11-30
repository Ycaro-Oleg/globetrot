import { formatMoney, SUGGESTED_DESTINATIONS, suggestPlan } from '@globetrot/domain';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../components/button';
import { Screen } from '../../components/screen';
import { Card } from '../../components/states';
import { Text } from '../../components/text';
import { flagEmoji } from '../../lib/flags';
import { answersKey, CURRENT_TRIP_KEY } from '../../lib/funnel';
import { useLocale } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { writeJson } from '../../lib/storage';

const DAYS = 10;

/** Ready plans from the domain catalog that become a trip in one tap (`/v1/trips/from-suggestion`). */
export default function Discover() {
  const t = useTranslations('mobile.discover');
  const tc = useTranslations('mobile.common');
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  // One key per destination per visit: a double tap finds the same trip, a later visit can make another.
  const [visit] = useState(() => Math.random().toString(36).slice(2, 10));

  const use = async (destination: string) => {
    setBusy(destination);
    const body = {
      destination: destination as 'japan',
      likes: [],
      days: DAYS,
      comfort: 'comfort' as const,
      currency: 'USD',
      estimateLabel: tc('estimate'),
      locale,
    };
    const { data } = await api.POST('/v1/trips/from-suggestion', {
      body,
      headers: { 'Idempotency-Key': answersKey({ ...body, visit }) },
    });
    setBusy(null);
    if (data) {
      await writeJson(CURRENT_TRIP_KEY, data.id);
      await queryClient.invalidateQueries();
      router.navigate('/(tabs)');
    }
  };

  return (
    <Screen>
      <Text variant="display">{t('title')}</Text>
      <Text variant="body" tone="secondary">
        {t('body')}
      </Text>
      {SUGGESTED_DESTINATIONS.map((d) => {
        const plan = suggestPlan({ destination: d.id, likes: [], days: DAYS, comfort: 'comfort' });
        return (
          <Card key={d.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text
                style={{ fontSize: 30, lineHeight: 36 }}
                accessibilityElementsHidden
                importantForAccessibility="no"
              >
                {flagEmoji(d.stops[0]?.countryCode ?? '')}
              </Text>
              <View style={{ flex: 1 }}>
                <Text variant="heading">{locale === 'pt-BR' ? d.namePt : d.name}</Text>
                <Text variant="caption" tone="secondary">
                  {t('days', { days: DAYS })}
                  {plan
                    ? ` · ≈ ${formatMoney(plan.estimate.middle, locale, { precision: 'whole' })} ${tc('estimate').replace('≈ ', '')}`
                    : ''}
                </Text>
              </View>
            </View>
            <Button
              label={t('use')}
              variant="secondary"
              busy={busy === d.id}
              disabled={busy !== null}
              onPress={() => void use(d.id)}
            />
          </Card>
        );
      })}
    </Screen>
  );
}
