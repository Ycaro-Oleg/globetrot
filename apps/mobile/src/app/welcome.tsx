import { formatMoney, homeCity } from '@globetrot/domain';
import { formatYearMonth } from '@globetrot/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { MapIllustration } from '../components/illustrations';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { useLocale } from '../lib/i18n';
import { EMPTY_ANSWERS, onboardingPlan, upcomingMonths } from '../lib/onboarding';

/** The trip shown before anyone answers anything: a real estimate from the catalog, said as an example. */
const EXAMPLE = { destination: 'portugal', 'pt-BR': 'sao-paulo', en: 'new-york' } as const;

export default function Welcome() {
  const t = useTranslations('mobile');
  const { locale } = useLocale();
  const reduced = useReducedMotion();
  const [today] = useState(() => new Date());
  const enter = (delay: number) => (reduced ? undefined : FadeInDown.delay(delay).duration(280));

  const origin = EXAMPLE[locale];
  const month = upcomingMonths(today)[11]!;
  const plan = onboardingPlan(
    { ...EMPTY_ANSWERS, destination: EXAMPLE.destination, month, origin },
    today,
    locale,
  );
  const city = homeCity(origin);
  const money = (value: Parameters<typeof formatMoney>[0]) =>
    formatMoney(value, locale, { precision: 'whole' });

  return (
    <Screen
      brand
      footer={
        <>
          <Button label={t('welcome.start')} onPress={() => router.push('/onboarding')} />
          <Button
            label={t('welcome.haveAccount')}
            variant="ghost"
            onPress={() => router.push('/sign-in')}
          />
        </>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Image
          source={require('../../assets/icon.png')}
          style={{ width: 36, height: 36, borderRadius: 10 }}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <Text variant="heading" accessibilityRole="text">
          Globetrot
        </Text>
      </View>
      <View style={{ flex: 1, justifyContent: 'center', gap: 24 }}>
        <Animated.View entering={enter(0)}>
          <MapIllustration
            destination={EXAMPLE.destination}
            answer={
              plan?.monthly && city
                ? {
                    title: t('welcome.example', {
                      destination: plan.destinationName,
                      days: plan.days,
                      city: locale === 'pt-BR' ? city.pt : city.en,
                    }),
                    detail: t('welcome.exampleCost', {
                      cost: money(plan.estimate),
                      monthly: money(plan.monthly),
                      month: formatYearMonth(month, locale),
                    }),
                  }
                : null
            }
          />
        </Animated.View>
        <Animated.View entering={enter(80)} style={{ gap: 10 }}>
          <Text variant="hero">{t('welcome.title')}</Text>
          <Text variant="body" tone="secondary">
            {t('welcome.body')}
          </Text>
        </Animated.View>
      </View>
    </Screen>
  );
}
