/**
 * The offer after the onboarding, and whenever a plan's limit is reached: Explorer is highlighted with the yearly
 * price chosen, the trip pass sits below it and Voyager is one tap away. Prices, and whether there is a free trial,
 * are the store's answer for this person; the terms under the button say what is charged, that a plan renews and how
 * to cancel (store rules). Without an account the choice is kept and the store's sheet opens by itself right after the
 * sign-up. When the store sells nothing (no RevenueCat keys or no offering yet) there is no price and no promise of
 * one: the account's first week has everything.
 */
import { PLAN_TERMS, TRIP_PASS } from '@globetrot/domain';
import { router, useIsFocused } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useEffectEvent, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { Icon, type IconName } from '../components/icon';
import { Group, ListRow } from '../components/list-row';
import { PassSheet } from '../components/pass-sheet';
import { PlanCard } from '../components/plan-card';
import { Screen } from '../components/screen';
import { Segmented } from '../components/segmented';
import { useSnackbar } from '../components/snackbar';
import { Skeleton } from '../components/states';
import { Text } from '../components/text';
import { useClientConfig } from '../lib/client-config';
import { leaveOffer, startAt } from '../lib/enter-app';
import { webPage } from '../lib/env';
import { loadOfferChoice, saveOfferChoice, type OfferPeriod, type OfferPlan } from '../lib/offer';
import { storeName, storeSaving } from '../lib/purchases';
import { useTheme } from '../lib/theme';
import { isPaid, useStore } from '../lib/use-store';

type Pick = OfferPlan | 'pass';

export default function Offer() {
  const t = useTranslations('mobile.offer');
  const tc = useTranslations('mobile.common');
  const tp = useTranslations('tripPass');
  const ts = useTranslations('mobile.store');
  const tu = useTranslations('mobile.passes');
  const config = useClientConfig();
  const { show } = useSnackbar();
  const shop = useStore();
  const { signedIn, billing, store } = shop;
  const [pick, setPick] = useState<Pick>('explorer');
  const [period, setPeriod] = useState<OfferPeriod>('year');
  const [voyager, setVoyager] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [usingPass, setUsingPass] = useState(false);
  /** A choice made before the sign-up, still to be carried out. */
  const [resume, setResume] = useState(false);
  // Opened from the app (a limit, Profile): there is a screen to go back to.
  const [canGoBack] = useState(() => router.canGoBack());
  const pushed = signedIn && canGoBack;
  const focused = useIsFocused();

  useEffect(() => {
    void loadOfferChoice().then((choice) => {
      if (!choice) return;
      setPick(choice.kind === 'pass' ? 'pass' : choice.plan);
      if (choice.kind === 'plan') {
        setPeriod(choice.period);
        if (choice.plan === 'voyager') setVoyager(true);
      }
      if (signedIn) setResume(true);
    });
  }, [signedIn]);

  const onPlan = isPaid(billing?.access);
  const anyPlan = Object.keys(store.plans).length > 0;
  const sells = anyPlan || store.pass !== null;
  // A period or a plan the store does not list is not offered: what is left is chosen instead.
  const planFor = (plan: OfferPlan, wanted: OfferPeriod) => {
    const other = wanted === 'year' ? 'month' : 'year';
    if (store.plans[`${plan}:${wanted}`]) return { ...store.plans[`${plan}:${wanted}`]!, wanted };
    if (store.plans[`${plan}:${other}`])
      return { ...store.plans[`${plan}:${other}`]!, wanted: other as OfferPeriod };
    return null;
  };
  const explorerOffer = planFor('explorer', period);
  const voyagerOffer = planFor('voyager', period);
  const pass = store.pass;
  const chosen: Pick | null =
    pick === 'pass' && pass
      ? 'pass'
      : pick === 'voyager' && voyagerOffer
        ? 'voyager'
        : explorerOffer
          ? 'explorer'
          : pass
            ? 'pass'
            : voyagerOffer
              ? 'voyager'
              : null;
  const plan = chosen === 'explorer' ? explorerOffer : chosen === 'voyager' ? voyagerOffer : null;

  const finish = async () => {
    await saveOfferChoice({ kind: 'free' }).catch(() => undefined);
    if (signedIn) return leaveOffer();
    router.push('/sign-up');
  };

  const buy = async () => {
    setNotice(null);
    if (!chosen) return;
    if (!signedIn) {
      // The purchase needs the account: kept, and the store's sheet opens right after the sign-up.
      await saveOfferChoice(
        chosen === 'pass' ? { kind: 'pass' } : { kind: 'plan', plan: chosen, period: plan!.wanted },
      ).catch(() => undefined);
      return router.push('/sign-up');
    }
    const result = chosen === 'pass' ? await shop.buyPass(pass!) : await shop.buyPlan(plan!.pkg);
    if (result === 'bought' && chosen === 'pass') return setUsingPass(true);
    if (result === 'bought' || result === 'late') {
      show({
        message: result === 'late' ? ts('late') : ts('bought', { plan: t(chosen as OfferPlan) }),
      });
      return finish();
    }
    setNotice(shop.message(result));
  };

  const carryOn = useEffectEvent(() => {
    setResume(false);
    // Whatever happens next, the sheet opens by itself only this once.
    void saveOfferChoice({ kind: 'free' }).catch(() => undefined);
    if (onPlan) void finish();
    else if (sells) void buy();
  });
  const known = !shop.loading && !shop.problem;
  useEffect(() => {
    // Under the sign-up this screen is still there: only the one on show may open the store.
    if (!resume || !known || !focused) return;
    // The person sees where they are before the store's sheet comes up over it.
    const timer = setTimeout(() => carryOn(), 400);
    return () => clearTimeout(timer);
  }, [resume, known, focused]);

  const passes = billing?.passCredits ?? 0;
  const passSheet = signedIn ? (
    <PassSheet
      open={usingPass}
      onClose={(used) => {
        setUsingPass(false);
        if (!used) show({ message: tu('kept') });
        void finish();
      }}
    />
  ) : null;
  const heading = pushed ? 'display' : 'hero';

  if (shop.loading || shop.problem) {
    return (
      <Screen
        brand
        back={canGoBack}
        footer={
          <>
            {shop.problem ? (
              <Button label={tc('retry')} onPress={() => void shop.retry()} />
            ) : (
              <Button label={tc('loading')} busy onPress={() => undefined} />
            )}
            <Button
              label={pushed ? t('notNow') : t('continueFree')}
              variant="ghost"
              onPress={() => void finish()}
            />
          </>
        }
      >
        <Text variant={heading}>{t('title')}</Text>
        {shop.problem ? (
          <Text variant="body" tone="secondary" accessibilityLiveRegion="polite">
            {t('unreachable')}
          </Text>
        ) : (
          <>
            <Skeleton height={54} />
            <Skeleton height={176} />
            <Skeleton height={176} />
          </>
        )}
      </Screen>
    );
  }

  if (onPlan) {
    return (
      <Screen
        brand
        back={canGoBack}
        footer={<Button label={tc('continue')} onPress={() => void finish()} />}
      >
        <Text variant={heading}>
          {t('onPlanTitle', { plan: t(billing?.access === 'voyager' ? 'voyager' : 'explorer') })}
        </Text>
        <Text variant="body" tone="secondary">
          {t('onPlanBody')}
        </Text>
      </Screen>
    );
  }

  const usePass =
    passes > 0 ? (
      <Group>
        <ListRow
          icon="star"
          title={tu('use')}
          detail={tu('count', { count: passes })}
          onPress={() => setUsingPass(true)}
        />
      </Group>
    ) : null;

  // Nothing on sale: no price and no store terms, only what the person has.
  if (!sells || chosen === null) {
    if (billing?.access === 'free') {
      return (
        <Screen
          brand
          back={canGoBack}
          footer={
            <Button
              label={t('seeTrips')}
              onPress={() => {
                if (pushed) return router.dismissTo('/trips');
                startAt('/(tabs)');
                router.push('/trips');
              }}
            />
          }
        >
          <Text variant={heading}>{t('freeTitle')}</Text>
          <Text variant="body" tone="secondary">
            {t('freeBody')}
          </Text>
          {usePass}
          {passSheet}
        </Screen>
      );
    }
    const week: { icon: IconName; line: string }[] = [
      { icon: 'map', line: t('weekMap') },
      { icon: 'budget', line: t('weekBudget') },
      { icon: 'days', line: t('weekDays') },
      ...(config.features.pip ? [{ icon: 'pip' as const, line: t('weekPip') }] : []),
      { icon: 'people', line: t('weekPeople') },
    ];
    return (
      <Screen
        brand
        back={canGoBack}
        footer={
          <Button
            label={signedIn ? tc('continue') : t('weekStart')}
            onPress={() => void finish()}
          />
        }
      >
        <Text variant={heading}>{t('weekTitle')}</Text>
        <Text variant="body" tone="secondary">
          {t('weekBody')}
        </Text>
        <Group>
          {week.map((item) => (
            <ListRow key={item.line} icon={item.icon} title={item.line} />
          ))}
        </Group>
        <Text variant="label" tone="secondary">
          {t('weekAfter')}
        </Text>
        {usePass}
        {passSheet}
      </Screen>
    );
  }

  const saving = storeSaving(store.plans, chosen === 'voyager' ? 'voyager' : 'explorer');
  const bothPeriods = (['explorer', 'voyager'] as const).some(
    (key) => store.plans[`${key}:year`] && store.plans[`${key}:month`],
  );
  const full =
    billing !== undefined &&
    (billing.overLimit ||
      (billing.maxActiveTrips !== null && billing.countedTrips >= billing.maxActiveTrips));
  const planPrice = (offer: NonNullable<typeof plan>) =>
    t('price', { price: offer.price, period: offer.wanted });

  return (
    <Screen
      brand
      back={canGoBack}
      footer={
        <>
          {notice ? (
            <Text
              variant="label"
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
              style={{ textAlign: 'center' }}
            >
              {notice}
            </Text>
          ) : null}
          <Button
            label={
              plan === null
                ? tp('cta', { price: pass?.priceString ?? '' })
                : plan.trialDays > 0
                  ? t('trial', { days: plan.trialDays })
                  : t('subscribe', { price: plan.price, period: plan.wanted })
            }
            busy={shop.busy === 'plan' || shop.busy === 'pass'}
            disabled={shop.busy !== null}
            onPress={() => void buy()}
          />
          <Text variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
            {plan === null
              ? t('termsPass', { price: pass?.priceString ?? '' })
              : plan.trialDays > 0
                ? t('terms', {
                    days: plan.trialDays,
                    price: plan.price,
                    period: plan.wanted,
                    store: storeName(),
                  })
                : t('termsPaid', {
                    price: plan.price,
                    period: plan.wanted,
                    store: storeName(),
                  })}
          </Text>
          <Button
            label={pushed ? t('notNow') : t('continueFree')}
            variant="ghost"
            disabled={shop.busy !== null}
            onPress={() => void finish()}
          />
        </>
      }
    >
      <Text variant={heading}>{t('title')}</Text>
      {full ? (
        <Text variant="body" tone="secondary">
          {t('limit', { max: PLAN_TERMS.explorer.maxActiveTrips ?? 0 })}
        </Text>
      ) : null}
      {usePass}
      {bothPeriods ? (
        <Segmented
          label={t('period')}
          value={period}
          onChange={setPeriod}
          options={[
            {
              value: 'year',
              label: saving > 0 ? t('yearlySaving', { percent: saving }) : t('yearly'),
            },
            { value: 'month', label: t('monthly') },
          ]}
        />
      ) : null}
      <View accessibilityRole="radiogroup" accessibilityLabel={t('choose')} style={{ gap: 12 }}>
        {explorerOffer ? (
          <PlanCard
            name={t('explorer')}
            price={planPrice(explorerOffer)}
            priceNote={
              explorerOffer.perMonth ? t('perMonth', { price: explorerOffer.perMonth }) : null
            }
            lines={[t('explorerLine1'), t('explorerLine2'), t('explorerLine3')]}
            selected={chosen === 'explorer'}
            onPress={() => setPick('explorer')}
          />
        ) : null}
        {pass ? (
          <PlanCard
            name={tp('title')}
            price={t('passOnce', { price: pass.priceString })}
            lines={[
              t('passLine1'),
              t('passLine2'),
              t('passLine3', { credits: TRIP_PASS.credits }),
              t('passLine4', { days: TRIP_PASS.daysAfterTrip }),
            ]}
            selected={chosen === 'pass'}
            onPress={() => setPick('pass')}
          />
        ) : null}
        {voyagerOffer && (voyager || !explorerOffer) ? (
          <PlanCard
            name={t('voyager')}
            price={planPrice(voyagerOffer)}
            priceNote={
              voyagerOffer.perMonth ? t('perMonth', { price: voyagerOffer.perMonth }) : null
            }
            lines={[t('voyagerLine')]}
            selected={chosen === 'voyager'}
            onPress={() => setPick('voyager')}
          />
        ) : null}
      </View>
      {voyagerOffer && explorerOffer && !voyager ? (
        <Button
          label={t('otherPlans')}
          variant="secondary"
          onPress={() => {
            setVoyager(true);
            setPick('voyager');
          }}
        />
      ) : null}
      <FreePlan lines={[t('freeLine1'), t('freeLine2'), t('freeLine3')]} title={t('free')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
        {signedIn ? (
          <Button
            label={t('restore')}
            variant="ghost"
            busy={shop.busy === 'restore'}
            disabled={shop.busy !== null}
            onPress={() => {
              setNotice(null);
              void shop.restore().then((result) => setNotice(shop.message(result)));
            }}
          />
        ) : null}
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
      {passSheet}
    </Screen>
  );
}

/** What stays without paying, said plainly beside the plans. */
function FreePlan({ title, lines }: { title: string; lines: readonly string[] }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 6, paddingHorizontal: 4 }}>
      <Text variant="bodyStrong">{title}</Text>
      {lines.map((line) => (
        <View key={line} style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ paddingTop: 1 }}>
            <Icon name="check" size={16} color={theme.color.textSecondary} />
          </View>
          <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
            {line}
          </Text>
        </View>
      ))}
    </View>
  );
}
