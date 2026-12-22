import { Redirect, Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { useTranslations } from 'use-intl';
import { Icon, type IconName } from '../../components/icon';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';

const icon = (name: IconName) =>
  function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Icon name={name} color={color} size={24} strokeWidth={focused ? 2.2 : 1.7} />;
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
      <Tabs.Screen name="index" options={{ title: t('trip'), tabBarIcon: icon('trip') }} />
      <Tabs.Screen
        name="discover"
        options={{ title: t('discover'), tabBarIcon: icon('discover') }}
      />
      <Tabs.Screen name="profile" options={{ title: t('profile'), tabBarIcon: icon('profile') }} />
    </Tabs>
  );
}
