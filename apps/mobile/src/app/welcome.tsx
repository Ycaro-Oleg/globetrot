import { Image } from 'expo-image';
import { router } from 'expo-router';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { MapIllustration } from '../components/illustrations';

export default function Welcome() {
  const t = useTranslations('mobile');
  const reduced = useReducedMotion();
  const enter = (delay: number) => (reduced ? undefined : FadeInDown.delay(delay).duration(320));
  return (
    <Screen
      brand
      footer={
        <>
          <Button label={t('welcome.start')} onPress={() => router.push('/onboarding')} />
          <Button
            label={t('welcome.haveAccount')}
            variant="ghost"
            onPress={() => router.push('/sign-in')}
          />
        </>
      }
    >
      <View style={{ flex: 1, justifyContent: 'center', gap: 28 }}>
        <Animated.View entering={enter(0)} style={{ alignItems: 'flex-start' }}>
          <Image
            source={require('../../assets/icon.png')}
            style={{ width: 64, height: 64, borderRadius: 16 }}
            accessibilityLabel="Globetrot"
          />
        </Animated.View>
        <Animated.View entering={enter(80)} style={{ gap: 12 }}>
          <Text variant="display">{t('welcome.title')}</Text>
          <Text variant="body" tone="secondary">
            {t('welcome.body')}
          </Text>
        </Animated.View>
        <Animated.View entering={enter(160)}>
          <MapIllustration destination="portugal" />
        </Animated.View>
      </View>
    </Screen>
  );
}
