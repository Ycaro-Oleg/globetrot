import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { Icon, type IconName } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

const TOOLS = [
  { key: 'map', icon: 'map', href: '/board' },
  { key: 'days', icon: 'days', href: '/days' },
  { key: 'budget', icon: 'budget', href: '/budget' },
  { key: 'lists', icon: 'lists', href: '/lists' },
] as const satisfies readonly { key: string; icon: IconName; href: string }[];

/** The trip's four tools in one row; with large text they sit two by two, so no word is cut. */
export function TripShortcuts() {
  const t = useTranslations('mobile.home');
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const roomy = fontScale > 1.15;
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={t('shortcuts')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
    >
      {TOOLS.map((tool) => (
        <PressableScale
          key={tool.key}
          accessibilityRole="button"
          accessibilityLabel={t(tool.key)}
          onPress={() => router.push(tool.href)}
          containerStyle={{ flexGrow: 1, flexBasis: roomy ? '40%' : 0 }}
          style={{
            minHeight: roomy ? 56 : 72,
            flexDirection: roomy ? 'row' : 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: roomy ? 10 : 6,
            paddingHorizontal: 4,
            paddingVertical: 8,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: theme.color.hairline,
            backgroundColor: theme.color.card,
          }}
        >
          <Icon name={tool.icon} color={theme.color.text} />
          <Text variant="label">{t(tool.key)}</Text>
        </PressableScale>
      ))}
    </View>
  );
}
