import { ActivityIndicator, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { Button } from './button';
import { Text } from './text';

export function Loading() {
  const theme = useTheme();
  const t = useTranslations('mobile.common');
  return (
    <View
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}
      accessibilityLabel={t('loading')}
    >
      <ActivityIndicator color={theme.color.text} />
    </View>
  );
}

export function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('mobile.common');
  return (
    <View style={{ gap: 12, padding: 24 }}>
      <Text variant="body" tone="secondary">
        {t('error')}
      </Text>
      <Button label={t('retry')} variant="secondary" onPress={onRetry} />
    </View>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.color.card, borderRadius: 24, padding: 18, gap: 10 }}>
      {children}
    </View>
  );
}
