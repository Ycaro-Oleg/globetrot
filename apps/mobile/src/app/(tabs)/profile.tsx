/**
 * Who the person is, what their plan gives and until when, and everything they can buy, restore or manage. What the
 * account can use (`access`) decides what is offered; who charges it (`provider`) only decides where it is managed.
 */
import { TRIP_PASS } from '@globetrot/domain';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../components/button';
import { Group, ListRow } from '../../components/list-row';
import { PassSheet } from '../../components/pass-sheet';
import { Screen } from '../../components/screen';
import { useSnackbar } from '../../components/snackbar';
import { Card, Failed, OfflineNote, Skeleton } from '../../components/states';
import { Text } from '../../components/text';
import { startAt } from '../../lib/enter-app';
import { useLocale } from '../../lib/i18n';
import { clearAnswers } from '../../lib/onboarding';
import { manageSubscriptions, storeName } from '../../lib/purchases';
import { useBilling, useMe } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { isPaid, useStore } from '../../lib/use-store';

export default function Profile() {
  const t = useTranslations('mobile.profile');
  const to = useTranslations('mobile.offer');
  const ts = useTranslations('mobile.store');
  const tu = useTranslations('mobile.passes');
  const theme = useTheme();
  const { locale } = useLocale();
  const { signOut } = useSession();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const me = useMe();
  const billingQuery = useBilling();
  const shop = useStore();
  const { store } = shop;
  const [usingPass, setUsingPass] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const billing = billingQuery.data;
  const access = billing?.access;
  const paid = isPaid(access);
  const passes = billing?.passCredits ?? 0;
  const chargedBy =
    billing?.provider === 'app_store'
      ? 'App Store'
      : billing?.provider === 'play_store'
        ? 'Google Play'
        : null;
  const onWeb = paid && chargedBy === null;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));

  const say = (result: Parameters<typeof shop.message>[0]) => {
    const message = result === 'bought' ? t('bought') : shop.message(result);
    if (message) show({ message });
  };
  const spinner = (key: string) =>
    shop.busy === key ? <ActivityIndicator color={theme.color.text} /> : undefined;

  const manage = async () => {
    if (onWeb) return show({ message: t('managedOnWeb') });
    if (!(await manageSubscriptions()))
      show({ message: ts('manageFailed', { store: chargedBy ?? storeName() }) });
  };
  const leave = async () => {
    setLeaving(true);
    // Answers kept from this account's first run are not the next person's trip.
    await clearAnswers().catch(() => undefined);
    await signOut();
    startAt('/sign-in');
  };

  return (
    <Screen
      tab
      title={me.data?.name || t('title')}
      onRefresh={() =>
        Promise.all([me.refetch(), queryClient.invalidateQueries({ queryKey: ['billing'] })])
      }
    >
      {me.data ? (
        <Text variant="body" tone="secondary" style={{ marginTop: -12 }}>
          {me.data.email}
        </Text>
      ) : null}
      {billing && billingQuery.isError ? (
        <OfflineNote onRetry={() => void billingQuery.refetch()} />
      ) : null}
      {billing ? (
        <Card>
          <Text variant="label" tone="secondary">
            {t('plan')}
          </Text>
          <Text variant="title" accessibilityRole="text">
            {access === 'explorer'
              ? to('explorer')
              : access === 'voyager'
                ? to('voyager')
                : access === 'trial'
                  ? t('trialDays', { days: billing.trialDaysLeft })
                  : to('free')}
          </Text>
          {paid ? (
            <>
              {billing.status === 'past_due' ? (
                <Text variant="body" tone="danger">
                  {t('pastDue')}
                </Text>
              ) : billing.status === 'canceled' ? (
                <Text variant="body" tone="secondary">
                  {t('ends', { date: date(billing.endsAt ?? billing.credits.periodEnd) })}
                </Text>
              ) : billing.renewsAt ? (
                <Text variant="body" tone="secondary">
                  {t('renews', { date: date(billing.renewsAt) })}
                </Text>
              ) : null}
              <Text variant="body" tone="secondary">
                {chargedBy ? t('managedByStore', { store: chargedBy }) : t('managedOnWeb')}
              </Text>
            </>
          ) : (
            <>
              <Text variant="body" tone="secondary">
                {t(access === 'trial' ? 'trialDetail' : 'freeDetail')}
              </Text>
              <Button label={t('seePlans')} onPress={() => router.push('/offer')} />
            </>
          )}
        </Card>
      ) : billingQuery.isError ? (
        <Failed onRetry={() => void billingQuery.refetch()} />
      ) : (
        <Skeleton height={168} />
      )}

      <Group>
        {billing ? (
          <ListRow
            icon="pip"
            title={t('credits')}
            value={billing.credits.total.toLocaleString(locale)}
          />
        ) : null}
        {passes > 0 ? (
          <ListRow
            icon="star"
            title={tu('use')}
            detail={tu('count', { count: passes })}
            onPress={() => setUsingPass(true)}
          />
        ) : null}
        {/* A plan already covers every trip, so the pass is not sold to someone who has one. */}
        {store.pass && billing && !paid ? (
          <ListRow
            icon="trip"
            title={t('tripPassTitle')}
            detail={t('tripPassDetail', { credits: TRIP_PASS.credits })}
            value={store.pass.priceString}
            trailing={spinner('pass')}
            onPress={() =>
              void shop.buyPass(store.pass!).then((result) => {
                if (result === 'bought') setUsingPass(true);
                else say(result);
              })
            }
          />
        ) : null}
        {store.credits.map((product) => (
          <ListRow
            key={product.identifier}
            icon="add"
            title={t(product.identifier.startsWith('credits_200') ? 'credits200' : 'credits50')}
            detail={t('creditsDetail')}
            value={product.priceString}
            trailing={spinner(product.identifier)}
            onPress={() => void shop.buyCredits(product).then(say)}
          />
        ))}
        <ListRow
          icon="undo"
          title={to('restore')}
          trailing={spinner('restore')}
          onPress={() => void shop.restore().then(say)}
        />
        <ListRow
          icon="calendar"
          title={t('manage')}
          detail={onWeb ? null : (chargedBy ?? storeName())}
          onPress={() => void manage()}
        />
      </Group>

      <Group>
        <ListRow icon="trip" title={t('trips')} onPress={() => router.push('/trips')} />
        <ListRow icon="settings" title={t('settings')} onPress={() => router.push('/settings')} />
      </Group>
      <View>
        <Button label={t('signOut')} variant="ghost" busy={leaving} onPress={() => void leave()} />
      </View>
      <PassSheet open={usingPass} onClose={() => setUsingPass(false)} />
    </Screen>
  );
}
