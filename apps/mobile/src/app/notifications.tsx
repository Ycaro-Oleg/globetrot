/**
 * The notification prompt, right after the onboarding: what the person gets first, then the system's own dialog
 * only if they tap "Turn on". "Not now" never asks the system, so the prompt can be offered again in Settings.
 */
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { Icon, type IconName } from '../components/icon';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { enterApp } from '../lib/enter-app';
import { enableNotifications, markAsked } from '../lib/notifications';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

const ITEMS = [
  { key: 'weekly', icon: 'budget' },
  { key: 'countdown', icon: 'calendar' },
  { key: 'trial', icon: 'time' },
  { key: 'together', icon: 'people' },
] as const satisfies readonly { key: string; icon: IconName }[];

export default function NotificationsPrompt() {
  const t = useTranslations('mobile.notifications');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);

  const allow = async () => {
    setBusy(true);
    const outcome = await enableNotifications(api).catch(() => 'unregistered' as const);
    setBusy(false);
    // Said "no" to the system: it stays on the screen until they move on, not for a second and a half.
    if (outcome === 'denied') setDenied(true);
    else await enterApp();
  };
  const later = async () => {
    await markAsked().catch(() => undefined);
    await enterApp();
  };

  return (
    <Screen
      brand
      footer={
        denied ? (
          <>
            <Text
              variant="label"
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
              style={{ textAlign: 'center' }}
            >
              {t('denied')}
            </Text>
            <Button label={tc('continue')} onPress={() => void enterApp()} />
          </>
        ) : (
          <>
            <Button label={t('allow')} onPress={() => void allow()} busy={busy} />
            <Button
              label={t('later')}
              variant="ghost"
              disabled={busy}
              onPress={() => void later()}
            />
          </>
        )
      }
    >
      <View style={{ gap: 12, marginTop: 24 }}>
        <Text variant="hero">{t('title')}</Text>
        <Text variant="body" tone="secondary">
          {t('body')}
        </Text>
      </View>
      <View style={{ gap: 10 }}>
        {ITEMS.map((item, i) => (
          <Animated.View
            key={item.key}
            entering={reduced ? undefined : FadeInDown.delay(60 * i).duration(260)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              minHeight: 64,
              backgroundColor: theme.color.card,
              borderRadius: 20,
              paddingHorizontal: 14,
              paddingVertical: 10,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.primaryTint,
              }}
            >
              <Icon name={item.icon} color={theme.color.text} />
            </View>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {t(item.key)}
            </Text>
          </Animated.View>
        ))}
      </View>
    </Screen>
  );
}
