/**
 * The first-run onboarding: questions with big emoji cards and feature screens built from real UI, in the order
 * the plan sets (#236). Tapping an answer moves on; feature screens have "Continue". "Skip" goes straight to the
 * offer. The answers stay on the phone until there is an account.
 */
import { SUGGESTED_DESTINATIONS, formatMoney } from '@globetrot/domain';
import { formatYearMonth } from '@globetrot/i18n';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, ScrollView, View } from 'react-native';
import Animated, { FadeIn, Keyframe, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import {
  MapIllustration,
  PipIllustration,
  SavingsIllustration,
  StampsIllustration,
  TogetherIllustration,
} from '../components/illustrations';
import { OptionCard } from '../components/option-card';
import { PressableScale } from '../components/pressable-scale';
import { BrandBackground, OnboardingHeader } from '../components/screen';
import { Text } from '../components/text';
import { useClientConfig } from '../lib/client-config';
import { flagEmoji } from '../lib/flags';
import { useLocale } from '../lib/i18n';
import {
  currencyOf,
  EMPTY_ANSWERS,
  homeCitiesFor,
  loadAnswers,
  onboardingPlan,
  PLAN_CURRENCIES,
  saveAnswers,
  upcomingMonths,
  type OnboardingAnswers,
  type PlanningAnswer,
  type WhoAnswer,
} from '../lib/onboarding';
import { useTheme } from '../lib/theme';

type Step =
  | 'planning'
  | 'map'
  | 'where'
  | 'from'
  | 'when'
  | 'savings'
  | 'who'
  | 'together'
  | 'pip'
  | 'stamps';

const PLANNING: { value: PlanningAnswer; emoji: string }[] = [
  { value: 'spreadsheet', emoji: '🗂️' },
  { value: 'notes', emoji: '📝' },
  { value: 'someone', emoji: '🙋' },
  { value: 'notYet', emoji: '✨' },
];
const WHO: { value: WhoAnswer; emoji: string }[] = [
  { value: 'solo', emoji: '🎒' },
  { value: 'couple', emoji: '💞' },
  { value: 'friends', emoji: '🥳' },
  { value: 'family', emoji: '👨‍👩‍👧' },
];

/** A step comes in from the right, a little: forward, never a slide across the whole screen. */
const STEP_IN = new Keyframe({
  0: { opacity: 0, transform: [{ translateX: 24 }] },
  100: { opacity: 1, transform: [{ translateX: 0 }] },
});

export default function Onboarding() {
  const t = useTranslations('mobile');
  const to = useTranslations('onboarding');
  const theme = useTheme();
  const { locale } = useLocale();
  const reduced = useReducedMotion();
  const config = useClientConfig();
  const [answers, setAnswers] = useState<OnboardingAnswers>(EMPTY_ANSWERS);
  const [index, setIndex] = useState(0);
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    void loadAnswers().then(setAnswers);
  }, []);

  const steps = useMemo<Step[]>(() => {
    const list: Step[] = ['planning', 'map', 'where'];
    if (answers.destination) list.push('from');
    list.push('when', 'savings', 'who');
    list.push(answers.who === 'solo' ? 'stamps' : 'together');
    list.push(config.features.pip ? 'pip' : answers.who === 'solo' ? 'together' : 'stamps');
    return list;
  }, [answers.destination, answers.who, config.features.pip]);
  const step = steps[index] ?? 'planning';

  const update = (patch: Partial<OnboardingAnswers>) => {
    const next = { ...answers, ...patch };
    setAnswers(next);
    void saveAnswers(next);
  };
  const next = useCallback(() => {
    if (index + 1 >= steps.length) router.push('/offer');
    else setIndex(index + 1);
  }, [index, steps.length]);
  const back = useCallback(() => {
    if (index === 0) router.back();
    else setIndex(index - 1);
  }, [index]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  }, [back]);

  const answer = (patch: Partial<OnboardingAnswers>) => {
    update(patch);
    setTimeout(next, reduced ? 0 : 180);
  };

  const plan = onboardingPlan(answers, today, locale);
  const money = (value: Parameters<typeof formatMoney>[0]) =>
    formatMoney(value, locale, { precision: 'whole' });

  const question = (
    title: string,
    options: {
      key: string;
      emoji: string;
      label: string;
      selected: boolean;
      onPress: () => void;
    }[],
  ) => (
    <View style={{ flex: 1, gap: 28 }}>
      <Text variant="display" style={{ marginTop: 12 }}>
        {title}
      </Text>
      <View
        accessibilityRole="radiogroup"
        style={{ gap: 12, marginTop: 'auto', marginBottom: 'auto' }}
      >
        {options.map((o) => (
          <OptionCard
            key={o.key}
            emoji={o.emoji}
            label={o.label}
            selected={o.selected}
            onPress={o.onPress}
          />
        ))}
      </View>
    </View>
  );

  const feature = (title: string, body: string, picture: React.ReactNode) => (
    <View style={{ flex: 1, gap: 20 }}>
      <View style={{ gap: 10, marginTop: 8 }}>
        <Text variant="title" style={{ textAlign: 'center' }}>
          {title}
        </Text>
        <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>
          {body}
        </Text>
      </View>
      <View style={{ marginTop: 'auto', marginBottom: 'auto' }}>{picture}</View>
    </View>
  );

  let content: React.ReactNode;
  switch (step) {
    case 'planning':
      content = question(
        t('onboarding.planning.title'),
        PLANNING.map((o) => ({
          key: o.value,
          emoji: o.emoji,
          label: t(`onboarding.planning.${o.value}`),
          selected: answers.planning === o.value,
          onPress: () => answer({ planning: o.value }),
        })),
      );
      break;
    case 'map':
      content = feature(
        t('onboarding.map.title'),
        t('onboarding.map.body'),
        <MapIllustration destination={answers.destination} />,
      );
      break;
    case 'where':
      content = question(t('onboarding.where.title'), [
        ...SUGGESTED_DESTINATIONS.map((d) => ({
          key: d.id,
          emoji: flagEmoji(d.stops[0]?.countryCode ?? ''),
          label: locale === 'pt-BR' ? d.namePt : d.name,
          selected: answers.destination === d.id,
          onPress: () => answer({ destination: d.id }),
        })),
        {
          key: 'none',
          emoji: '🧭',
          label: t('onboarding.where.notSure'),
          selected: false,
          onPress: () => answer({ destination: null }),
        },
      ]);
      break;
    case 'from':
      content = (
        <View style={{ flex: 1, gap: 16 }}>
          <Text variant="display" style={{ marginTop: 12 }}>
            {to('originLabel')}
          </Text>
          <Text variant="body" tone="secondary">
            {to('originHint')}
          </Text>
          <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
            {homeCitiesFor(locale).map((city) => (
              <OptionCard
                key={city.id}
                emoji={flagEmoji(city.countryCode)}
                label={locale === 'pt-BR' ? city.pt : city.en}
                selected={answers.origin === city.id}
                onPress={() => answer({ origin: city.id })}
              />
            ))}
            <OptionCard
              emoji="🧭"
              label={t('onboarding.from.skip')}
              selected={false}
              onPress={() => answer({ origin: null })}
            />
          </View>
        </View>
      );
      break;
    case 'when':
      content = (
        <View style={{ flex: 1, gap: 28 }}>
          <Text variant="display" style={{ marginTop: 12 }}>
            {t('onboarding.when.title')}
          </Text>
          <View
            accessibilityRole="radiogroup"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}
          >
            {upcomingMonths(today).map((month) => {
              const selected = answers.month === month;
              return (
                <PressableScale
                  key={month}
                  haptic="selection"
                  onPress={() => answer({ month })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={formatYearMonth(month, locale)}
                  style={{
                    minHeight: 48,
                    paddingHorizontal: 18,
                    borderRadius: 99,
                    justifyContent: 'center',
                    backgroundColor: selected ? theme.color.text : theme.color.card,
                  }}
                >
                  <Text variant="label" tone={selected ? 'onPrimary' : 'primary'}>
                    {formatYearMonth(month, locale)}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
          <OptionCard
            emoji="🗓️"
            label={t('onboarding.when.notSure')}
            selected={false}
            onPress={() => answer({ month: null })}
          />
        </View>
      );
      break;
    case 'savings':
      content = (
        <View style={{ flex: 1, gap: 20 }}>
          <View style={{ gap: 10, marginTop: 8 }}>
            <Text variant="title" style={{ textAlign: 'center' }}>
              {plan?.monthly && answers.month
                ? t('onboarding.savings.title', {
                    monthly: money(plan.monthly),
                    month: formatYearMonth(answers.month, locale),
                  })
                : t('onboarding.savings.titleNoPlan')}
            </Text>
            <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>
              {plan
                ? t('onboarding.savings.body', {
                    destination: plan.destinationName,
                    days: plan.days,
                    cost: `≈ ${money(plan.estimate)}`,
                  })
                : t('onboarding.savings.bodyNoPlan')}
            </Text>
          </View>
          <SavingsIllustration
            monthly={plan?.monthly ?? null}
            estimate={plan?.estimate ?? null}
            label={plan?.destinationName}
          />
          <View style={{ gap: 8 }}>
            <Text variant="label" tone="secondary">
              {t('onboarding.savings.currency')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {PLAN_CURRENCIES.map((code) => {
                const selected = currencyOf(answers, locale) === code;
                return (
                  <PressableScale
                    key={code}
                    haptic="selection"
                    onPress={() => update({ currency: code })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={code}
                    style={{
                      minHeight: 44,
                      minWidth: 64,
                      paddingHorizontal: 14,
                      borderRadius: 99,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selected ? theme.color.text : theme.color.card,
                    }}
                  >
                    <Text variant="label" tone={selected ? 'onPrimary' : 'primary'}>
                      {code}
                    </Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
          </View>
        </View>
      );
      break;
    case 'who':
      content = question(
        t('onboarding.who.title'),
        WHO.map((o) => ({
          key: o.value,
          emoji: o.emoji,
          label: t(`onboarding.who.${o.value}`),
          selected: answers.who === o.value,
          onPress: () => answer({ who: o.value }),
        })),
      );
      break;
    case 'together':
      content = feature(
        t('onboarding.together.title'),
        t('onboarding.together.body'),
        <TogetherIllustration />,
      );
      break;
    case 'pip':
      content = feature(
        t('onboarding.pip.title'),
        t('onboarding.pip.body'),
        <PipIllustration destination={answers.destination} />,
      );
      break;
    case 'stamps':
      content = feature(
        t('onboarding.stamps.title'),
        t('onboarding.stamps.body'),
        <StampsIllustration />,
      );
      break;
  }

  const isFeature =
    step === 'map' ||
    step === 'savings' ||
    step === 'together' ||
    step === 'pip' ||
    step === 'stamps';

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.page }}>
      <BrandBackground />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <OnboardingHeader
          step={index + 1}
          total={steps.length + 1}
          onBack={back}
          onSkip={() => router.push('/offer')}
        />
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, padding: 24 }}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            key={step}
            entering={reduced ? FadeIn.duration(150) : STEP_IN.duration(260)}
            style={{ flex: 1 }}
          >
            {content}
          </Animated.View>
        </ScrollView>
        {isFeature ? (
          <View style={{ paddingHorizontal: 24, paddingBottom: 12 }}>
            <Button label={t('common.continue')} onPress={next} />
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  );
}
