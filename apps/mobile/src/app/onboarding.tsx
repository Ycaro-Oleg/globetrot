/**
 * The first-run onboarding: questions with big emoji cards and feature screens built from real UI, in the order
 * the plan sets (#236). Tapping an answer moves on; feature screens have "Continue". "Skip" goes straight to the
 * offer. The answers stay on the phone until there is an account. What moves a step on without an answer ("Not sure
 * yet", "Continue") is pinned under the content, so nobody has to scroll to find it.
 */
import { SUGGESTED_DESTINATIONS, formatMoney } from '@globetrot/domain';
import { formatYearMonth } from '@globetrot/i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, ScrollView, View } from 'react-native';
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
import { TextField } from '../components/text-field';
import { useClientConfig } from '../lib/client-config';
import { flagEmoji } from '../lib/flags';
import { useLocale } from '../lib/i18n';
import {
  currencyOf,
  EMPTY_ANSWERS,
  loadAnswers,
  onboardingPlan,
  PLAN_CURRENCIES,
  saveAnswers,
  searchHomeCities,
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
  const [cityQuery, setCityQuery] = useState('');
  const [today] = useState(() => new Date());
  const moving = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (moving.current) clearTimeout(moving.current);
    if (index > 0) setIndex(index - 1);
    else if (router.canGoBack()) router.back();
    else router.replace('/welcome');
  }, [index]);

  // Only while this screen is in front: it stays in the stack under the ones after it, where back is theirs.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [back]),
  );

  useEffect(
    () => () => {
      if (moving.current) clearTimeout(moving.current);
    },
    [],
  );
  const answer = (patch: Partial<OnboardingAnswers>) => {
    update(patch);
    // Long enough to see the choice land; a second tap changes it instead of skipping a step.
    if (moving.current) clearTimeout(moving.current);
    moving.current = setTimeout(next, reduced ? 0 : 180);
  };

  const plan = onboardingPlan(answers, today, locale);
  // Without a destination or a month there is no answer of their own yet: an example says what it will look like.
  const example = plan?.monthly
    ? plan
    : onboardingPlan(
        {
          ...answers,
          destination: answers.destination ?? 'portugal',
          month: answers.month ?? upcomingMonths(today)[11]!,
        },
        today,
        locale,
      );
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
    <View style={{ flex: 1, gap: 20 }}>
      <Text variant="hero">{title}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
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
      <View style={{ gap: 10 }}>
        <Text variant="hero">{title}</Text>
        <Text variant="body" tone="secondary">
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
      content = (
        <View style={{ gap: 20 }}>
          <Text variant="hero">{t('onboarding.where.title')}</Text>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t('onboarding.where.title')}
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          >
            {SUGGESTED_DESTINATIONS.map((d) => (
              <View key={d.id} style={{ flexBasis: '45%', flexGrow: 1 }}>
                <OptionCard
                  tile
                  emoji={flagEmoji(d.stops[0]?.countryCode ?? '')}
                  label={locale === 'pt-BR' ? d.namePt : d.name}
                  selected={answers.destination === d.id}
                  onPress={() => answer({ destination: d.id })}
                />
              </View>
            ))}
          </View>
        </View>
      );
      break;
    case 'from': {
      const cities = searchHomeCities(cityQuery, locale);
      content = (
        <View style={{ gap: 16 }}>
          <Text variant="hero">{to('originLabel')}</Text>
          <Text variant="body" tone="secondary">
            {to('originHint')}
          </Text>
          <TextField
            label={t('onboarding.from.search')}
            value={cityQuery}
            onChangeText={setCityQuery}
            placeholder={to('originPlaceholder')}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="search"
          />
          {cities.length === 0 ? (
            <Text variant="body" tone="secondary" accessibilityLiveRegion="polite">
              {t('onboarding.from.none')}
            </Text>
          ) : (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={to('originLabel')}
              style={{ gap: 8 }}
            >
              {cities.map((city) => (
                <OptionCard
                  key={city.id}
                  tile
                  emoji={flagEmoji(city.countryCode)}
                  label={locale === 'pt-BR' ? city.pt : city.en}
                  selected={answers.origin === city.id}
                  onPress={() => answer({ origin: city.id })}
                />
              ))}
            </View>
          )}
        </View>
      );
      break;
    }
    case 'when':
      content = (
        <View style={{ gap: 20 }}>
          <Text variant="hero">{t('onboarding.when.title')}</Text>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t('onboarding.when.title')}
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          >
            {upcomingMonths(today).map((month) => {
              const selected = answers.month === month;
              return (
                <PressableScale
                  key={month}
                  haptic="selection"
                  onPress={() => answer({ month })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={formatYearMonth(month, locale)}
                  containerStyle={{ flexBasis: '45%', flexGrow: 1 }}
                  style={{
                    minHeight: 52,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 16,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: selected ? theme.color.primary : theme.color.card,
                  }}
                >
                  <Text
                    variant="label"
                    tone={selected ? 'onPrimary' : 'primary'}
                    style={{ textAlign: 'center', alignSelf: 'stretch' }}
                  >
                    {formatYearMonth(month, locale)}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </View>
      );
      break;
    case 'savings':
      content = (
        <View style={{ flex: 1, gap: 20 }}>
          <View style={{ gap: 10 }}>
            <Text variant="hero">
              {plan?.monthly && answers.month
                ? t('onboarding.savings.title', {
                    monthly: money(plan.monthly),
                    month: formatYearMonth(answers.month, locale),
                  })
                : t('onboarding.savings.titleNoPlan')}
            </Text>
            <Text variant="body" tone="secondary">
              {plan
                ? t('onboarding.savings.body', {
                    destination: plan.destinationName,
                    days: plan.days,
                    cost: `≈ ${money(plan.estimate)}`,
                  })
                : t('onboarding.savings.bodyNoPlan')}
            </Text>
          </View>
          {example?.monthly ? (
            <SavingsIllustration
              monthly={example.monthly}
              estimate={example.estimate}
              label={t(plan?.monthly ? 'onboarding.savings.goal' : 'onboarding.savings.example', {
                destination: example.destinationName,
                month: formatYearMonth(answers.month ?? upcomingMonths(today)[11]!, locale),
              })}
            />
          ) : null}
          <View style={{ gap: 8 }}>
            <Text variant="label" tone="secondary">
              {t('onboarding.savings.currency')}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              accessibilityRole="radiogroup"
              accessibilityLabel={t('onboarding.savings.currency')}
              style={{ marginHorizontal: -24 }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}
            >
              {PLAN_CURRENCIES.map((code) => {
                const selected = currencyOf(answers, locale) === code;
                return (
                  <PressableScale
                    key={code}
                    haptic="selection"
                    onPress={() => update({ currency: code })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, checked: selected }}
                    accessibilityLabel={code}
                    style={{
                      minHeight: 48,
                      minWidth: 64,
                      paddingHorizontal: 14,
                      borderRadius: 99,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selected ? theme.color.primary : theme.color.card,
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

  /** What moves the step on without picking one of its answers. */
  const skipAnswer =
    step === 'where'
      ? { label: t('onboarding.where.notSure'), patch: { destination: null } }
      : step === 'from'
        ? { label: t('onboarding.from.skip'), patch: { origin: null } }
        : step === 'when'
          ? { label: t('onboarding.when.notSure'), patch: { month: null } }
          : null;
  const isFeature = !skipAnswer && step !== 'planning' && step !== 'who';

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
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView
            // Each step starts at its top.
            key={step}
            contentContainerStyle={{
              flexGrow: 1,
              paddingHorizontal: 24,
              paddingTop: 16,
              paddingBottom: 16,
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              entering={reduced ? FadeIn.duration(150) : STEP_IN.duration(260)}
              style={{ flex: 1 }}
            >
              {content}
            </Animated.View>
          </ScrollView>
          {isFeature || skipAnswer ? (
            <View style={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 12 }}>
              {skipAnswer ? (
                <Button
                  label={skipAnswer.label}
                  variant="secondary"
                  onPress={() => answer(skipAnswer.patch)}
                />
              ) : (
                <Button label={t('common.continue')} onPress={next} />
              )}
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
