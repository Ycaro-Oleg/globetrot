/**
 * The offer after the onboarding: Globetrot is free, Explorer is highlighted with the yearly plan chosen and a
 * 7-day free trial; Voyager is one tap below. The terms under the button say the price after the trial, that it
 * renews and how to cancel (store rules). Purchases arrive with store billing (#237): until then the trial button
 * says so and continues, and the account's free week has everything unlocked.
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
import { useLocale } from '../lib/i18n';
import { loadAnswers } from '../lib/onboarding';
import {
  offerPrice,
  saveOfferChoice,
  yearlySaving,
  type OfferPeriod,
  type OfferPlan,
} from '../lib/offer';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

export default function Offer() {
  const t = useTranslations('mobile.offer');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const { locale } = useLocale();
  const { status } = useSession();
  const [currency, setCurrency] = useState<string | null>(null);
  const [plan, setPlan] = useState<OfferPlan>('explorer');
  const [period, setPeriod] = useState<OfferPeriod>('year');
  const [notice, setNotice] = useState(false);

  useEffect(() => {
    void loadAnswers().then((a) => setCurrency(a.currency));
  }, []);

  const price = formatMoney(offerPrice(plan, period, currency), locale);
  const store = Platform.OS === 'ios' ? 'App Store' : 'Google Play';
  const after = status === 'signedIn' ? '/(tabs)' : '/sign-up';

  const startTrial = async () => {
    await saveOfferChoice({ kind: 'trial', plan, period });
    if (!notice) {
      setNotice(true);
      return;
    }
    router.replace(after);
  };
  const continueFree = async () => {
    await saveOfferChoice({ kind: 'free' });
    router.replace(after);
  };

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
          <Button label={notice ? tc('continue') : t('trial')} onPress={() => void startTrial()} />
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
        <Button
          label={t('privacyLink')}
          variant="ghost"
          onPress={() => void WebBrowser.openBrowserAsync(webPage('/privacy'))}
        />
      </View>
    </Screen>
  );
}
