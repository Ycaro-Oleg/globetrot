/**
 * The onboarding's feature pictures, built from real UI pieces (not images): they follow the theme and the
 * language, and stay sharp. They are decorative: screen readers skip them, the screen's text says the same.
 * Motion is rare-tier (first run only): the airmail route draws in, stamps land. Reduced motion shows the end state.
 */
import { formatMoney, suggestedDestination, type Money } from '@globetrot/domain';
import { useEffect, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  Keyframe,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { Icon } from './icon';
import { Text } from './text';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

function Frame({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        backgroundColor: theme.dark ? theme.color.pageAlt : '#FFFFFFB3',
        borderRadius: 36,
        padding: 16,
        gap: 12,
        boxShadow: theme.dark ? undefined : '0 18px 40px rgba(28, 28, 30, 0.10)',
      }}
    >
      {children}
    </View>
  );
}

function Card({ children, style }: { children: ReactNode; style?: object }) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.color.card,
          borderRadius: 20,
          padding: 14,
          boxShadow: theme.dark ? undefined : '0 4px 14px rgba(28, 28, 30, 0.07)',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const W = 300;
const H = 190;

/**
 * The chosen destination's stops on a little sea, joined by an airmail route that draws itself. `answer` puts what
 * the trip costs under it, in place of the first stop.
 */
export function MapIllustration({
  destination,
  answer,
}: {
  destination: string | null;
  answer?: { title: string; detail: string } | null;
}) {
  const theme = useTheme();
  const { locale } = useLocale();
  const t = useTranslations('mobile.illustrations');
  const reduced = useReducedMotion();
  const place = suggestedDestination(destination ?? 'portugal') ?? suggestedDestination('portugal');
  const stops = (place?.stops ?? []).slice(0, 4);

  const points = useMemo(() => {
    const lats = stops.map((s) => s.latitude);
    const lngs = stops.map((s) => s.longitude);
    const [minLat, maxLat, minLng, maxLng] = [
      Math.min(...lats),
      Math.max(...lats),
      Math.min(...lngs),
      Math.max(...lngs),
    ];
    const spanLat = Math.max(maxLat - minLat, 0.5);
    const spanLng = Math.max(maxLng - minLng, 0.5);
    return stops.map((s) => ({
      x: 40 + ((s.longitude - minLng) / spanLng) * (W - 80),
      y: 34 + ((maxLat - s.latitude) / spanLat) * (H - 80),
    }));
  }, [stops]);

  const path = points
    .map((p, i) => {
      if (i === 0) return `M${p.x} ${p.y}`;
      const prev = points[i - 1]!;
      const cx = (prev.x + p.x) / 2;
      const cy = Math.min(prev.y, p.y) - 34;
      return `Q${cx} ${cy} ${p.x} ${p.y}`;
    })
    .join(' ');

  const LENGTH = 900;
  const offset = useSharedValue(reduced ? 0 : LENGTH);
  useEffect(() => {
    if (!reduced) offset.set(withDelay(250, withTiming(0, { duration: 1400, easing: EASE_OUT })));
  }, [offset, reduced]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: offset.get() }));
  const first = stops[0];

  return (
    <Frame>
      <View style={{ borderRadius: 24, overflow: 'hidden', aspectRatio: W / H }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
          <Rect
            x={0}
            y={0}
            width={W}
            height={H}
            fill={theme.color.sea}
            opacity={theme.dark ? 0.25 : 0.35}
          />
          <Path
            d="M-10 150 C 60 120, 90 170, 150 150 S 260 120, 320 160 L 320 200 L -10 200 Z"
            fill={theme.color.land}
            opacity={0.18}
          />
          <Path
            d="M200 -10 C 230 30, 280 20, 320 40 L 320 -10 Z"
            fill={theme.color.land}
            opacity={0.14}
          />
          <AnimatedPath
            d={path}
            stroke={theme.color.airmailDeep}
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${LENGTH}`}
            animatedProps={animatedProps}
          />
          {points.map((p, i) => (
            <Circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={8}
              fill={i === 0 ? theme.color.cta : theme.color.card}
              stroke={theme.color.text}
              strokeWidth={2.5}
            />
          ))}
        </Svg>
      </View>
      {first ? (
        <Animated.View entering={reduced ? FadeIn : FadeIn.delay(900).duration(300)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: theme.color.cta,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {answer ? (
                <Icon name="flight" size={20} color={theme.color.onCta} />
              ) : (
                <Text variant="label" tone="onCta">
                  1
                </Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">
                {answer?.title ?? (locale === 'pt-BR' ? first.namePt : first.name)}
              </Text>
              <Text variant="caption" tone="secondary">
                {answer?.detail ?? t('nights', { count: first.nights })}
              </Text>
            </View>
          </Card>
        </Animated.View>
      ) : null}
    </Frame>
  );
}

/** The savings answer as a card: the monthly amount, a bar that fills, the estimate under it. `label` says for what. */
export function SavingsIllustration({
  monthly,
  estimate,
  label,
}: {
  monthly: Money;
  estimate: Money;
  label: string;
}) {
  const theme = useTheme();
  const { locale } = useLocale();
  const t = useTranslations('mobile');
  const reduced = useReducedMotion();
  const fill = useSharedValue(reduced ? 0.62 : 0.08);
  useEffect(() => {
    if (!reduced) fill.set(withDelay(300, withTiming(0.62, { duration: 900, easing: EASE_OUT })));
  }, [fill, reduced]);
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.get() }] }));
  const show = (value: Money) => formatMoney(value, locale, { precision: 'whole' });
  return (
    <Frame>
      <Card style={{ gap: 10 }}>
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text variant="display" style={{ fontSize: 40, lineHeight: 46 }}>
            {show(monthly)}
          </Text>
          <Text variant="body" tone="secondary">
            {t('onboarding.savings.perMonth')}
          </Text>
        </View>
        <View
          style={{
            height: 12,
            borderRadius: 6,
            backgroundColor: theme.color.savingsTint,
            overflow: 'hidden',
          }}
        >
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: '100%',
                backgroundColor: theme.color.savings,
                transformOrigin: 'left',
              },
              bar,
            ]}
          />
        </View>
        <Text variant="caption" tone="secondary">
          {show(estimate)} {t('common.estimate')}
        </Text>
      </Card>
    </Frame>
  );
}

/** Three people on one plan, each with how much of their part they saved. */
export function TogetherIllustration() {
  const theme = useTheme();
  const t = useTranslations('mobile.illustrations');
  const people = [
    { name: t('you'), color: theme.color.cta, ink: theme.color.onCta, saved: 0.7 },
    { name: t('friendA'), color: theme.color.primary, ink: theme.color.onPrimary, saved: 0.45 },
    { name: t('friendB'), color: theme.color.savings, ink: theme.color.onSavings, saved: 0.9 },
  ];
  return (
    <Frame>
      {people.map((p, i) => (
        <Animated.View key={p.name} entering={FadeIn.delay(150 * i).duration(250)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: p.color,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text variant="bodyStrong" style={{ color: p.ink }}>
                {p.name.slice(0, 1)}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text variant="label">{p.name}</Text>
              <View
                style={{ height: 8, borderRadius: 4, backgroundColor: theme.color.savingsTint }}
              >
                <View
                  style={{
                    height: 8,
                    borderRadius: 4,
                    width: `${p.saved * 100}%`,
                    backgroundColor: theme.color.savings,
                  }}
                />
              </View>
            </View>
            <Text variant="caption" tone="secondary">
              {Math.round(p.saved * 100)}% {t('saved')}
            </Text>
          </Card>
        </Animated.View>
      ))}
    </Frame>
  );
}

/** Pip's change list: each change has its own box to tick, and nothing applies until you say so. */
export function PipIllustration({ destination }: { destination: string | null }) {
  const theme = useTheme();
  const { locale } = useLocale();
  const t = useTranslations('mobile.illustrations');
  const place = suggestedDestination(destination ?? 'portugal') ?? suggestedDestination('portugal');
  const [a, b] = place?.stops ?? [];
  const name = (s: typeof a) => (s ? (locale === 'pt-BR' ? s.namePt : s.name) : '');
  const changes = [t('pipAdd', { place: name(b ?? a) }), t('pipMove', { place: name(a) })];
  return (
    <Frame>
      <Card style={{ backgroundColor: theme.color.nested }}>
        <Text variant="body">{t('pipAsk', { place: name(a) })}</Text>
      </Card>
      {changes.map((c, i) => (
        <Animated.View key={i} entering={FadeIn.delay(250 + 200 * i).duration(250)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                backgroundColor: theme.color.text,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="check" size={14} strokeWidth={3} color={theme.color.onPrimary} />
            </View>
            <Text variant="label" style={{ flex: 1 }}>
              {c}
            </Text>
          </Card>
        </Animated.View>
      ))}
      <View
        style={{
          alignSelf: 'flex-end',
          backgroundColor: theme.color.text,
          borderRadius: 99,
          paddingHorizontal: 18,
          paddingVertical: 10,
        }}
      >
        <Text variant="label" tone="onPrimary">
          {t('approve')}
        </Text>
      </View>
    </Frame>
  );
}

/** A stamp landing on the page: it comes down from a little above the paper, never from nothing. */
const THUMP = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 1.3 }] },
  70: { opacity: 1, transform: [{ scale: 0.96 }], easing: EASE_OUT },
  100: { opacity: 1, transform: [{ scale: 1 }] },
});

/** A passport page; stamps land one after another. */
export function StampsIllustration() {
  const theme = useTheme();
  const t = useTranslations('mobile.illustrations');
  const reduced = useReducedMotion();
  const stamps = [
    { label: t('stampFlight'), color: theme.color.airmailDeep, rotate: '-8deg' },
    { label: t('stampMoney'), color: theme.color.savings, rotate: '6deg' },
    { label: t('stampBag'), color: theme.color.cta, rotate: '-3deg' },
  ];
  return (
    <Frame>
      <Card style={{ minHeight: 200, gap: 14 }}>
        <Text
          variant="label"
          tone="secondary"
          style={{ letterSpacing: 2, textTransform: 'uppercase' }}
        >
          {t('passport')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
          {stamps.map((s, i) => (
            <Animated.View
              key={s.label}
              entering={reduced ? FadeIn.delay(100 * i) : THUMP.delay(350 + 380 * i).duration(320)}
            >
              <View
                style={{
                  width: 92,
                  height: 92,
                  borderRadius: 46,
                  borderWidth: 3,
                  borderColor: s.color,
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: [{ rotate: s.rotate }],
                }}
              >
                <View
                  style={{
                    width: 76,
                    height: 76,
                    borderRadius: 38,
                    borderWidth: 1.5,
                    borderColor: s.color,
                    borderStyle: 'dashed',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text variant="label" style={{ color: s.color, textTransform: 'uppercase' }}>
                    {s.label}
                  </Text>
                </View>
              </View>
            </Animated.View>
          ))}
        </View>
      </Card>
    </Frame>
  );
}
