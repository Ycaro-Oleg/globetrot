import { Redirect, Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';
import { useTranslations } from 'use-intl';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';

const icon = (glyph: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return (
      <Text
        style={{ fontSize: 20, color }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {glyph}
      </Text>
    );
  };

/** The phone navigation the web designed (`nav-model`): Trip, Discover, Profile. Tabs never slide. */
export default function TabsLayout() {
  const t = useTranslations('mobile.tabs');
  const theme = useTheme();
  const { status } = useSession();
  if (status === 'signedOut') return <Redirect href="/sign-in" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarActiveTintColor: theme.color.text,
        tabBarInactiveTintColor: theme.color.textTertiary,
        tabBarStyle: {
          backgroundColor: theme.color.card,
          borderTopColor: theme.color.rule,
          minHeight: 64,
        },
        tabBarLabelStyle: { fontFamily: theme.font.bodySemi, fontSize: 12 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('trip'), tabBarIcon: icon('🧳') }} />
      <Tabs.Screen name="discover" options={{ title: t('discover'), tabBarIcon: icon('🧭') }} />
      <Tabs.Screen name="profile" options={{ title: t('profile'), tabBarIcon: icon('🙂') }} />
    </Tabs>
  );
}
