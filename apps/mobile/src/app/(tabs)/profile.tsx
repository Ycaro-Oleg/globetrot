import { router } from 'expo-router';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../components/button';
import { Screen } from '../../components/screen';
import { Card } from '../../components/states';
import { Text } from '../../components/text';
import { useBilling, useMe } from '../../lib/queries';
import { useSession } from '../../lib/session';

export default function Profile() {
  const t = useTranslations('mobile.profile');
  const to = useTranslations('mobile.offer');
  const me = useMe();
  const billing = useBilling();
  const { signOut } = useSession();
  const access = billing.data?.access;
  return (
    <Screen>
      <Text variant="display">{me.data?.name ?? t('title')}</Text>
      {me.data ? (
        <Text variant="body" tone="secondary">
          {me.data.email}
        </Text>
      ) : null}
      <Card>
        <Text variant="label" tone="secondary">
          {t('plan')}
        </Text>
        <Text variant="heading">
          {access === 'explorer'
            ? to('explorer')
            : access === 'voyager'
              ? to('voyager')
              : access === 'trial'
                ? to('explorer')
                : to('free')}
        </Text>
        {access === 'trial' && billing.data ? (
          <Text variant="body" tone="secondary">
            {t('trialDays', { days: billing.data.trialDaysLeft })}
          </Text>
        ) : null}
        <Button label={to('trial')} variant="secondary" onPress={() => router.push('/offer')} />
      </Card>
      <View style={{ gap: 8 }}>
        <Button label={t('trips')} variant="secondary" onPress={() => router.push('/trips')} />
        <Button
          label={t('settings')}
          variant="secondary"
          onPress={() => router.push('/settings')}
        />
        <Button
          label={t('signOut')}
          variant="ghost"
          onPress={() => void signOut().then(() => router.replace('/sign-in'))}
        />
      </View>
    </Screen>
  );
}
