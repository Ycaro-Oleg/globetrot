import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

/** The warm wash behind the welcome and onboarding: cream into the page colour, the brand's paper. */
export function BrandBackground() {
  const theme = useTheme();
  const colors = theme.dark
    ? (['#2B1E1A', '#1C1C1E', theme.color.page] as const)
    : (['#FBE0D6', '#FFF5E1', theme.color.page] as const);
  return (
    <LinearGradient
      colors={colors}
      locations={[0, 0.45, 1]}
      style={{ position: 'absolute', inset: 0 }}
    />
  );
}

/** A plain screen: safe areas, the page colour, scrolling content and an optional footer pinned to the bottom. */
export function Screen({
  children,
  footer,
  brand,
  scroll = true,
}: {
  children: ReactNode;
  footer?: ReactNode;
  brand?: boolean;
  scroll?: boolean;
}) {
  const theme = useTheme();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={{ padding: 24, gap: 20, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={{ flex: 1, padding: 24, gap: 20 }}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: theme.color.page }}>
      {brand ? <BrandBackground /> : null}
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {body}
          {footer ? (
            <View style={{ paddingHorizontal: 24, paddingBottom: 12, gap: 8 }}>{footer}</View>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

/** Back (circle), the progress bar and "Skip", as in the onboarding. The bar's fill is out of flow, so only it moves. */
export function OnboardingHeader({
  step,
  total,
  onBack,
  onSkip,
}: {
  step: number;
  total: number;
  onBack?: () => void;
  onSkip?: () => void;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile');
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 20,
        paddingTop: 8,
        minHeight: 56,
      }}
    >
      {onBack ? (
        <PressableScale
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: theme.color.card,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="heading" style={{ lineHeight: 24 }}>
            ←
          </Text>
        </PressableScale>
      ) : (
        <View style={{ width: 48 }} />
      )}
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('onboarding.progress', { current: step, total })}
        accessibilityValue={{ min: 0, max: total, now: step }}
        style={{
          flex: 1,
          height: 6,
          borderRadius: 3,
          backgroundColor: theme.dark ? '#FFFFFF22' : '#FFFFFFB3',
          overflow: 'hidden',
        }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: `${Math.round((step / total) * 100)}%`,
            backgroundColor: theme.color.text,
            borderRadius: 3,
            transitionProperty: 'width',
            transitionDuration: 250,
          }}
        />
      </View>
      {onSkip ? (
        <PressableScale
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel={t('common.skip')}
          style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 }}
        >
          <Text variant="bodyStrong" tone="secondary">
            {t('common.skip')}
          </Text>
        </PressableScale>
      ) : (
        <View style={{ width: 48 }} />
      )}
    </View>
  );
}

export function FieldError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text variant="label" tone="danger" accessibilityLiveRegion="polite" accessibilityRole="alert">
      {message}
    </Text>
  );
}
