import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../components/button';
import { Screen } from '../../components/screen';
import { Card } from '../../components/states';
import { Text } from '../../components/text';
import { buyOnce, loadOneTime, manageSubscriptions, purchasesAvailable } from '../../lib/purchases';
import { useBilling, useMe } from '../../lib/queries';
import { useSession } from '../../lib/session';

export default function Profile() {
  const t = useTranslations('mobile.profile');
  const to = useTranslations('mobile.offer');
  const me = useMe();
  const billing = useBilling();
  const { signOut, api } = useSession();
  const access = billing.data?.access;
  const provider = billing.data?.provider;
  const storeName = provider === 'app_store' ? 'App Store' : 'Google Play';
  const products = useQuery({
    queryKey: ['store-products'],
    enabled: purchasesAvailable(),
    queryFn: loadOneTime,
  });
  const [note, setNote] = useState<string | null>(null);
  const label = (id: string) =>
    id.startsWith('credits_200')
      ? t('credits200')
      : id.startsWith('credits_50')
        ? t('credits50')
        : t('tripPass');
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
        {provider === 'app_store' || provider === 'play_store' ? (
          <>
            <Text variant="body" tone="secondary">
              {t('managedByStore', { store: storeName })}
            </Text>
            <Button
              label={t('manageStore', { store: storeName })}
              variant="secondary"
              onPress={() => void manageSubscriptions()}
            />
          </>
        ) : access === 'trial' || access === 'free' ? (
          <Button label={to('trial')} variant="secondary" onPress={() => router.push('/offer')} />
        ) : null}
      </Card>
      {(products.data ?? []).length > 0 ? (
        <Card>
          <Text variant="label" tone="secondary">
            {t('buyTitle')}
          </Text>
          {(products.data ?? []).map((product) => (
            <Button
              key={product.identifier}
              label={`${label(product.identifier)} · ${product.priceString}`}
              variant="secondary"
              onPress={() =>
                void buyOnce(api, product).then((result) => {
                  if (result === 'bought') {
                    setNote(t('bought'));
                    void billing.refetch();
                  }
                })
              }
            />
          ))}
          {note ? (
            <Text variant="label" tone="savings" accessibilityLiveRegion="polite">
              {note}
            </Text>
          ) : null}
        </Card>
      ) : null}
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
