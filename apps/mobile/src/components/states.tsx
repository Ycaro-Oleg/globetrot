import { ActivityIndicator, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { Button } from './button';
import { Icon } from './icon';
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

/** A white surface with the web's hairline. */
export function Card({ children, padded = true }: { children: React.ReactNode; padded?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.color.card,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.color.hairline,
        padding: padded ? 16 : 0,
        gap: padded ? 10 : 0,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

/** Above a screen that shows what the phone kept, when the server cannot be reached. */
export function OfflineNote({ onRetry }: { onRetry?: () => void }) {
  const theme = useTheme();
  const t = useTranslations('mobile.common');
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 48,
        paddingLeft: 14,
        paddingRight: 6,
        borderRadius: 14,
        backgroundColor: theme.color.primaryTint,
      }}
    >
      <Icon name="offline" size={18} color={theme.color.text} />
      <Text variant="label" style={{ flex: 1, paddingVertical: 8 }}>
        {t('offlineCopy')}
      </Text>
      {onRetry ? <Button label={t('retry')} variant="ghost" onPress={onRetry} /> : null}
    </View>
  );
}

/** Grey bars where the content will be, so nothing jumps when it arrives. */
export function Skeleton({ height = 96 }: { height?: number }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height, borderRadius: 16, backgroundColor: theme.color.primaryTint }}
    />
  );
}
