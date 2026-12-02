/**
 * The notification prompt, right after the onboarding: what the person gets first, then the system's own dialog
 * only if they tap "Turn on". "Not now" never asks the system, so the prompt can be offered again in Settings.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { FieldError, Screen } from '../components/screen';
import { Text } from '../components/text';
import { enableNotifications, markAsked } from '../lib/notifications';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

const ITEMS = [
  { key: 'weekly', emoji: '💰' },
  { key: 'countdown', emoji: '⏳' },
  { key: 'trial', emoji: '🔔' },
  { key: 'together', emoji: '👋' },
] as const;

export default function NotificationsPrompt() {
  const t = useTranslations('mobile.notifications');
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const allow = async () => {
    setBusy(true);
    const outcome = await enableNotifications(api).catch(() => 'denied' as const);
    setBusy(false);
    if (outcome === 'denied') {
      setNote(t('denied'));
      setTimeout(() => router.replace('/(tabs)'), 1600);
      return;
    }
    router.replace('/(tabs)');
  };
  const later = async () => {
    await markAsked();
    router.replace('/(tabs)');
  };

  return (
    <Screen
      brand
      footer={
        <>
          <Button label={t('allow')} onPress={() => void allow()} busy={busy} />
          <Button label={t('later')} variant="ghost" onPress={() => void later()} />
        </>
      }
    >
      <Text
        style={{ fontSize: 56, lineHeight: 64 }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        🛎️
      </Text>
      <Text variant="display">{t('title')}</Text>
      <Text variant="body" tone="secondary">
        {t('body')}
      </Text>
      <View style={{ gap: 10 }}>
        {ITEMS.map((item, i) => (
          <Animated.View
            key={item.key}
            entering={reduced ? undefined : FadeInDown.delay(80 * i).duration(260)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              backgroundColor: theme.color.card,
              borderRadius: 20,
              padding: 16,
            }}
          >
            <Text
              style={{ fontSize: 24, lineHeight: 30 }}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              {item.emoji}
            </Text>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {t(item.key)}
            </Text>
          </Animated.View>
        ))}
      </View>
      <FieldError message={note} />
    </Screen>
  );
}
