/**
 * The Budget on the phone (#239): the savings answer (the domain's own rule, recomputed as the monthly amount
 * changes), the six-month bars with a text summary, the money charts (how the savings grow, how much is settled,
 * where the money goes; `money-charts.tsx`), and the costs with
 * an add form and remove with undo. The same endpoints as the web's Budget screen.
 */
import { chartBars, livePlan, parseAmount } from '@globetrot/client-core';
import { formatMoney, fromDecimal, money, toLocalDate, type Money } from '@globetrot/domain';
import { formatYearMonth } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { FieldError, Screen } from '../components/screen';
import { Card, Failed, Loading } from '../components/states';
import { Text } from '../components/text';
import { GroupMoneyCard } from '../components/group-money-card';
import { CategoryBars, SavingsChart, StatusBar } from '../components/money-charts';
import { MilesCard } from '../components/miles-card';
import { TextField } from '../components/text-field';
import { PressableScale } from '../components/pressable-scale';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

const CATEGORIES = [
  'flights',
  'stay',
  'local_transport',
  'intercity_transport',
  'food',
  'experiences',
  'insurance',
  'documents',
  'taxes',
  'shopping',
  'buffer',
  'other',
] as const;
const STATUSES = ['estimate', 'confirmed', 'paid', 'unknown'] as const;
type Category = (typeof CATEGORIES)[number];
type Status = (typeof STATUSES)[number];
const STEP = 50;

const asMoney = (m: { amount: string; currency: string }): Money =>
  fromDecimal(m.amount, m.currency as never);

export default function Budget() {
  const t = useTranslations('mobile.budget');
  const tm = useTranslations('money');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { trip, loading } = useCurrentTrip();
  const tripId = trip?.id ?? null;

  const budget = useQuery({
    queryKey: ['budget', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data } = await api.GET('/v1/trips/{id}/budget', {
        params: { path: { id: tripId! } },
      });
      if (!data) throw new Error('budget');
      return data;
    },
  });
  const history = useQuery({
    queryKey: ['savings-history', tripId],
    enabled: !!tripId,
    queryFn: async () =>
      (
        await api.GET('/v1/trips/{id}/savings/history', {
          params: { path: { id: tripId! } },
        })
      ).data ?? null,
  });
  const expenses = useQuery({
    queryKey: ['expenses', tripId],
    enabled: !!tripId,
    queryFn: async () =>
      (await api.GET('/v1/trips/{id}/expenses', { params: { path: { id: tripId! } } })).data
        ?.expenses ?? [],
  });

  // The monthly amount: what the person chose here, until then what the trip already has.
  const [chosen, setMonthly] = useState<number | null>(null);
  const data = budget.data;
  const monthly = chosen ?? (data ? Math.round(Number(data.savings.monthly.amount)) : null);

  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<Category>('other');
  const [status, setStatus] = useState<Status>('estimate');
  const [currency, setCurrency] = useState('');
  const [fxRate, setFxRate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ id: string; name: string } | null>(null);

  // Today in the phone's own calendar, not UTC's (the evening in Brazil is already tomorrow in UTC).
  const todayIso = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);
  const today = useMemo(() => toLocalDate(todayIso), [todayIso]);
  const startDate = trip?.startDate ?? null;
  const live = useMemo(() => {
    if (!data || monthly === null) return null;
    const total = asMoney(data.total);
    const saved = asMoney(data.savings.saved);
    const perMonth = fromDecimal(String(monthly), total.currency);
    const start = startDate ? toLocalDate(startDate) : null;
    return {
      plan: livePlan({ total, saved, monthly: perMonth, startDate: start, today }),
      bars: chartBars({ total, saved, monthly: perMonth, startDate: start, today }),
      total,
      perMonth,
    };
  }, [data, monthly, startDate, today]);

  if (loading || budget.isLoading) return <Loading />;
  if (budget.error || !data || !trip) return <Failed onRetry={() => void budget.refetch()} />;
  const tripCurrency = data.currency;
  const fmt = (m: Money) => formatMoney(m, locale, { precision: 'whole' });
  /** A chart value (major units) in the trip's currency, whole units. */
  const whole = (value: number) => fmt(fromDecimal(value.toFixed(2), tripCurrency as never));
  const refresh = async () => {
    await Promise.all(
      ['budget', 'expenses', 'habit'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, tripId] }),
      ),
    );
  };

  const saveMonthly = async (next: number) => {
    setMonthly(next);
    await api.PUT('/v1/trips/{id}/savings', {
      params: { path: { id: trip.id } },
      body: { saved: data.savings.saved.amount, monthly: String(next) },
    });
    await refresh();
  };

  const addExpense = async () => {
    const parsed = parseAmount(amount, currency || tripCurrency);
    if (!description.trim() || !parsed) return setError(t('amount'));
    const other = (currency || tripCurrency) !== tripCurrency;
    const { error: failure } = await api.POST('/v1/trips/{id}/expenses', {
      params: { path: { id: trip.id } },
      body: {
        description: description.trim(),
        category,
        status,
        amount: amount.trim().replace(',', '.'),
        currency: currency || tripCurrency,
        ...(other ? { fxRate: fxRate.trim().replace(',', '.') } : {}),
      },
    });
    if (failure)
      return setError(t('fxRate', { currency: currency || tripCurrency, trip: tripCurrency }));
    setError(null);
    setDescription('');
    setAmount('');
    await refresh();
  };

  const removeExpense = async (id: string, name: string) => {
    await api.DELETE('/v1/trips/{id}/expenses/{expenseId}', {
      params: { path: { id: trip.id, expenseId: id } },
    });
    setRemoved({ id, name });
    await refresh();
  };

  const plan = live?.plan;
  const answer =
    !plan || plan.status === 'no-costs'
      ? t('answerNoCosts')
      : plan.status === 'fully-saved'
        ? t('answerFully')
        : plan.readyMonth && live
          ? t('answer', {
              monthly: fmt(live.perMonth),
              month: formatYearMonth(plan.readyMonth, locale),
            })
          : t('answerNoMonthly');

  const bars = live?.bars ?? [];
  const barSummary = bars
    .map((b) => `${formatYearMonth(b.month, locale)}: ${fmt(b.value)}`)
    .join('. ');

  return (
    <Screen>
      <Text variant="display">{t('title')}</Text>
      <Card>
        <Text variant="label" tone="secondary">
          {t('total')}
        </Text>
        <Text variant="display" style={{ fontSize: 34, lineHeight: 40 }}>
          {live ? fmt(live.total) : ''}
        </Text>
        <Text variant="caption" tone="secondary">
          {t('estimate')}
        </Text>
        <Text variant="body" accessibilityLiveRegion="polite">
          {answer}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="−"
            onPress={() => void saveMonthly(Math.max(0, (monthly ?? 0) - STEP))}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: theme.color.nested,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text variant="heading">−</Text>
          </PressableScale>
          <View
            style={{ flex: 1, alignItems: 'center' }}
            accessibilityRole="adjustable"
            accessibilityLabel={t('monthly')}
            accessibilityValue={{ text: fmt(live?.perMonth ?? money(0n, tripCurrency as never)) }}
          >
            <Text variant="caption" tone="secondary">
              {t('monthly')}
            </Text>
            <Text variant="title">{fmt(live?.perMonth ?? money(0n, tripCurrency as never))}</Text>
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="+"
            onPress={() => void saveMonthly((monthly ?? 0) + STEP)}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: theme.color.nested,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text variant="heading">+</Text>
          </PressableScale>
        </View>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Text variant="caption" tone="secondary">
            {t('saved')}: {fmt(asMoney(data.savings.saved))}
          </Text>
          <Text variant="caption" tone="secondary">
            {t('left')}: {fmt(asMoney(data.savings.left))}
          </Text>
        </View>
      </Card>

      {bars.length > 0 ? (
        <Card>
          <Text variant="label" tone="secondary">
            {t('bars')}
          </Text>
          <View
            accessible
            accessibilityLabel={`${t('bars')}. ${barSummary}`}
            style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 110 }}
          >
            {bars.map((bar) => {
              const share =
                live && live.total.amountMinor > 0n
                  ? Math.min(1, Number(bar.value.amountMinor) / Number(live.total.amountMinor))
                  : 0;
              return (
                <View key={bar.month} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <View
                    style={{
                      width: '100%',
                      height: Math.max(6, share * 80),
                      borderRadius: 8,
                      backgroundColor: bar.done ? theme.color.savings : theme.color.airmailDeep,
                    }}
                  />
                  <Text variant="caption" tone="secondary">
                    {bar.ready ? '✓ ' : ''}
                    {formatYearMonth(bar.month, locale).slice(0, 3)}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}

      {history.data ? (
        <SavingsChart
          history={history.data}
          budget={data}
          today={todayIso}
          locale={locale}
          money={whole}
        />
      ) : null}
      <StatusBar
        budget={data}
        money={whole}
        statusLabel={(status) => t(`statuses.${status}` as never)}
        estimateNote={tm('estimateNote')}
      />
      <CategoryBars
        budget={data}
        money={whole}
        percent={(share) =>
          new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
            share,
          )
        }
        categoryLabel={(category) => t(`categories.${category}` as never)}
      />

      <Card>
        <Text variant="label" tone="secondary">
          {t('costs')}
        </Text>
        {(expenses.data ?? []).length === 0 ? (
          <Text variant="body" tone="secondary">
            {t('noCosts')}
          </Text>
        ) : null}
        {(expenses.data ?? []).map((cost) => (
          <View
            key={cost.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}
          >
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{cost.description}</Text>
              <Text variant="caption" tone="secondary">
                {t(`categories.${cost.category}`)} · {t(`statuses.${cost.status}`)}
              </Text>
            </View>
            <Text variant="bodyStrong">{fmt(asMoney(cost.inTripCurrency))}</Text>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t('remove', { name: cost.description })}
              onPress={() => void removeExpense(cost.id, cost.description)}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="bodyStrong">✕</Text>
            </PressableScale>
          </View>
        ))}
        {removed ? (
          <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
            {t('removed')}: {removed.name}
          </Text>
        ) : null}
      </Card>

      <GroupMoneyCard tripId={trip.id} />
      <MilesCard tripId={trip.id} />

      <Card>
        <Text variant="label" tone="secondary">
          {t('addCost')}
        </Text>
        <TextField
          label={t('description')}
          value={description}
          onChangeText={setDescription}
          maxLength={120}
        />
        <TextField
          label={t('amount')}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
        />
        <TextField
          label={t('currency')}
          value={currency}
          onChangeText={(v) => setCurrency(v.toUpperCase().slice(0, 3))}
          placeholder={tripCurrency}
          autoCapitalize="characters"
        />
        {currency && currency !== tripCurrency ? (
          <TextField
            label={t('fxRate', { currency, trip: tripCurrency })}
            value={fxRate}
            onChangeText={setFxRate}
            keyboardType="decimal-pad"
          />
        ) : null}
        <Text variant="label" tone="secondary">
          {t('category')}
        </Text>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          accessibilityRole="radiogroup"
        >
          {CATEGORIES.map((value) => (
            <Button
              key={value}
              label={t(`categories.${value}`)}
              variant={category === value ? 'primary' : 'secondary'}
              onPress={() => setCategory(value)}
            />
          ))}
        </View>
        <Text variant="label" tone="secondary">
          {t('status')}
        </Text>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          accessibilityRole="radiogroup"
        >
          {STATUSES.map((value) => (
            <Button
              key={value}
              label={t(`statuses.${value}`)}
              variant={status === value ? 'primary' : 'secondary'}
              onPress={() => setStatus(value)}
            />
          ))}
        </View>
        <FieldError message={error} />
        <Button
          label={t('add')}
          onPress={() => void addExpense()}
          disabled={!description.trim() || !amount.trim()}
        />
      </Card>
    </Screen>
  );
}
