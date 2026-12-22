import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { Icon } from './icon';
import { IconButton } from './icon-button';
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

/**
 * A screen: safe areas, the page colour, a header with the way back, scrolling content and an optional footer pinned to
 * the bottom that rides above the keyboard. `title` puts the header on (a pushed screen gets its back button with it);
 * `tab` is for the tab screens, whose bottom inset belongs to the tab bar.
 */
export function Screen({
  children,
  footer,
  brand,
  scroll = true,
  title,
  back,
  actions,
  tab,
  onRefresh,
  onBack,
}: {
  children: ReactNode;
  footer?: ReactNode;
  brand?: boolean;
  scroll?: boolean;
  title?: string;
  /** Shows the back button; on by default when there is a title outside the tabs. */
  back?: boolean;
  /** Icon buttons at the end of the header. */
  actions?: ReactNode;
  tab?: boolean;
  /** Pull to refresh. */
  onRefresh?: () => Promise<unknown>;
  /** What the back button does, when leaving needs something first. */
  onBack?: () => void;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile.common');
  const [refreshing, setRefreshing] = useState(false);
  const showBack = back ?? (title !== undefined && !tab);
  const refresh = onRefresh
    ? async () => {
        setRefreshing(true);
        await onRefresh().catch(() => undefined);
        setRefreshing(false);
      }
    : undefined;
  const goBack =
    onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as const)));
  const padding = brand ? 24 : 16;
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={{
        padding,
        paddingBottom: 32,
        gap: brand ? 20 : 16,
        flexGrow: 1,
      }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={
        refresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.color.text}
            colors={[theme.color.text]}
            progressBackgroundColor={theme.color.card}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View style={{ flex: 1, padding, gap: 16 }}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: theme.color.page }}>
      {brand ? <BrandBackground /> : null}
      <SafeAreaView style={{ flex: 1 }} edges={tab ? ['top'] : ['top', 'bottom']}>
        {/* Android draws under the keyboard too (edge to edge), so the padding is needed on both systems. */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          {title !== undefined || showBack ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 56,
                paddingLeft: showBack ? 6 : 16,
                paddingRight: 8,
                gap: 4,
              }}
            >
              {showBack ? (
                <IconButton icon="back" variant="plain" label={t('back')} onPress={goBack} />
              ) : null}
              <Text
                variant={tab ? 'display' : 'heading'}
                accessibilityRole="header"
                style={{ flex: 1 }}
              >
                {title ?? ''}
              </Text>
              {actions}
            </View>
          ) : null}
          {body}
          {footer ? (
            <View style={{ paddingHorizontal: padding, paddingTop: 8, paddingBottom: 12, gap: 8 }}>
              {footer}
            </View>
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
          <Icon name="back" color={theme.color.text} />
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
