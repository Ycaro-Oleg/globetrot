/**
 * The offer after the onboarding: Globetrot is free, Explorer is highlighted with the yearly plan chosen and a
 * 7-day free trial; Voyager is one tap below. The terms under the button say the price after the trial, that it
 * renews and how to cancel (store rules). With store billing on (ADR-0042) the trial button opens the store's
 * purchase sheet and the price is the store's own; before there is an account the choice is kept and the sheet opens
 * right after sign-up. Without store billing (no RevenueCat keys yet) the button says so and continues: the
 * account's free week has everything unlocked.
 */
import { formatMoney } from '@globetrot/domain';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { PressableScale } from '../components/pressable-scale';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { webPage } from '../lib/env';
import { startingCurrency } from '@globetrot/i18n';
import { useLocale } from '../lib/i18n';
import { wasAsked } from '../lib/notifications';
import {
  offerPrice,
  saveOfferChoice,
  yearlySaving,
  type OfferPeriod,
  type OfferPlan,
} from '../lib/offer';
import {
  buyPlan,
  loadPlans,
  purchasesAvailable,
  restore,
  type PlanPackages,
} from '../lib/purchases';
import { useBilling } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

export default function Offer() {
  const t = useTranslations('mobile.offer');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const { locale } = useLocale();
  const { status, api } = useSession();
  const signedIn = status === 'signedIn';
  const billing = useBilling(signedIn);
  const [plans, setPlans] = useState<PlanPackages>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Globetrot's own prices follow the language (ADR-0043); the store's price strings replace them when they load.
  const currency = startingCurrency(locale);
  const [plan, setPlan] = useState<OfferPlan>('explorer');
  const [period, setPeriod] = useState<OfferPeriod>('year');
  const [notice, setNotice] = useState(false);

  useEffect(() => {
    if (purchasesAvailable())
      void loadPlans()
        .then(setPlans)
        .catch(() => setPlans({}));
  }, []);

  const pkg = plans[`${plan}:${period}`];
  const storeSells = purchasesAvailable() && Boolean(pkg);
  const price = pkg?.product.priceString ?? formatMoney(offerPrice(plan, period, currency), locale);
  const store = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
  // Already on a paid plan (on the web or in the store): nothing to sell here.
  const onPlan = billing.data && billing.data.access !== 'trial' && billing.data.access !== 'free';

  const next = async () => {
    await saveOfferChoice({ kind: 'free' });
    if (!signedIn) return router.replace('/sign-up');
    router.replace((await wasAsked()) ? '/(tabs)' : '/notifications');
  };

  const startTrial = async () => {
    setFailed(false);
    if (!signedIn) {
      // The purchase needs the account: kept, and the sheet opens right after sign-up.
      await saveOfferChoice({ kind: 'trial', plan, period });
      return router.replace('/sign-up');
    }
    if (storeSells && pkg) {
      setBusy(true);
      const result = await buyPlan(api, pkg);
      setBusy(false);
      if (result === 'bought') return next();
      if (result === 'failed') setFailed(true);
      return;
    }
    if (!notice) return setNotice(true);
    await next();
  };
  const continueFree = () => void next();

  const planCard = (value: OfferPlan, lines: string[]) => {
    const selected = plan === value;
    return (
      <PressableScale
        key={value}
        onPress={() => setPlan(value)}
        haptic="selection"
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={`${t(value)}. ${lines.join('. ')}`}
        style={{
          borderRadius: 24,
          padding: 18,
          gap: 8,
          backgroundColor: theme.color.card,
          borderWidth: 2,
          borderColor: selected ? theme.color.text : theme.color.outline,
        }}
      >
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Text variant="heading">{t(value)}</Text>
          {selected ? <Text variant="label">✓</Text> : null}
        </View>
        {lines.map((line) => (
          <Text key={line} variant="body" tone="secondary">
            • {line}
          </Text>
        ))}
      </PressableScale>
    );
  };

  return (
    <Screen
      brand
      footer={
        <>
          {notice ? (
            <Text
              variant="label"
              tone="secondary"
              accessibilityLiveRegion="polite"
              style={{ textAlign: 'center' }}
            >
              {t('storeSoon')}
            </Text>
          ) : null}
          {failed ? (
            <Text
              variant="label"
              tone="danger"
              accessibilityLiveRegion="polite"
              style={{ textAlign: 'center' }}
            >
              {tc('error')}
            </Text>
          ) : null}
          <Button
            label={onPlan || notice ? tc('continue') : t('trial')}
            busy={busy}
            onPress={() => (onPlan ? void next() : void startTrial())}
          />
          <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
            {t('terms', { price, period, store })}
          </Text>
          <Button label={t('continueFree')} variant="ghost" onPress={() => void continueFree()} />
        </>
      }
    >
      <Text variant="display">{t('title')}</Text>
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: theme.color.card,
          borderRadius: 99,
          padding: 4,
        }}
        accessibilityRole="radiogroup"
      >
        {(['year', 'month'] as const).map((value) => {
          const selected = period === value;
          return (
            <PressableScale
              key={value}
              onPress={() => setPeriod(value)}
              haptic="selection"
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              containerStyle={{ flex: 1 }}
              style={{
                minHeight: 44,
                borderRadius: 99,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? theme.color.text : 'transparent',
              }}
            >
              <Text variant="label" tone={selected ? 'onPrimary' : 'primary'}>
                {value === 'year'
                  ? `${t('yearly')} · -${yearlySaving(plan, currency)}%`
                  : t('monthly')}
              </Text>
            </PressableScale>
          );
        })}
      </View>
      {planCard('explorer', [t('explorerLine1'), t('explorerLine2'), t('explorerLine3')])}
      {plan === 'voyager' ? (
        planCard('voyager', [t('voyagerLine')])
      ) : (
        <Button label={t('otherPlans')} variant="secondary" onPress={() => setPlan('voyager')} />
      )}
      <View
        style={{
          borderRadius: 24,
          padding: 18,
          gap: 6,
          borderWidth: 1,
          borderColor: theme.color.outline,
        }}
      >
        <Text variant="bodyStrong">{t('free')}</Text>
        {[t('freeLine1'), t('freeLine2'), t('freeLine3')].map((line) => (
          <Text key={line} variant="caption" tone="secondary">
            • {line}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 24 }}>
        <Button
          label={t('termsLink')}
          variant="ghost"
          onPress={() => void WebBrowser.openBrowserAsync(webPage('/terms'))}
        />
        {signedIn && purchasesAvailable() ? (
          <Button
            label={t('restore')}
            variant="ghost"
            onPress={() => void restore(api).then(() => billing.refetch())}
          />
        ) : null}
        <Button
          label={t('privacyLink')}
          variant="ghost"
          onPress={() => void WebBrowser.openBrowserAsync(webPage('/privacy'))}
        />
      </View>
    </Screen>
  );
}
