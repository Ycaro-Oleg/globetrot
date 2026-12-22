/**
 * The Budget on the phone, in the order people open it for: how much the trip costs and whether they are on track
 * (the domain's own rule, recomputed while the monthly amount changes), the plan (per month and already saved), the
 * costs, then the charts, the group's parts and miles. Same endpoints as the web's Budget screen.
 */
import { livePlan } from '@globetrot/client-core';
import {
  formatMoney,
  fromDecimal,
  toLocalDate,
  type Money,
  type SavingsPlan,
} from '@globetrot/domain';
import { formatLocalDate, formatYearMonth } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { AmountSheet } from '../components/amount-sheet';
import { Button } from '../components/button';
import { bodyOf, CostSheet, type Cost, type CostBody } from '../components/cost-sheet';
import { IconButton } from '../components/icon-button';
import { GroupMoneyCard } from '../components/group-money-card';
import { Icon } from '../components/icon';
import { Group, ListRow } from '../components/list-row';
import { MilesCard } from '../components/miles-card';
import { CategoryBars, SavingsChart, StatusBar } from '../components/money-charts';
import { PressableScale } from '../components/pressable-scale';
import { Screen } from '../components/screen';
import { useSnackbar } from '../components/snackbar';
import { StartDateField, toCalendarDate } from '../components/start-date-field';
import { Card, Failed, OfflineNote, Skeleton } from '../components/states';
import { Text } from '../components/text';
import { asMoney, monthlyStep, stepped } from '../lib/amounts';
import { answersKey } from '../lib/funnel';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip, useDestinations } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import { useSavings } from '../lib/use-savings';

/** How many costs show before "See all". */
const FEW = 6;

export default function Budget() {
  const t = useTranslations('mobile.budget');
  const tb = useTranslations('budgetPage');
  const tm = useTranslations('money');
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { run } = useAction();
  const queryClient = useQueryClient();
  const { trip, loading, error: tripError, refetch } = useCurrentTrip();
  const tripId = trip?.id ?? null;
  const stops = useDestinations(tripId);
  const { chosen, chooseMonthly, saveSaved } = useSavings(tripId);
  const [sheet, setSheet] = useState<'monthly' | 'saved' | { cost: Cost | null } | null>(null);
  // Names one new cost until it is in: if the answer is lost, trying again cannot add it twice.
  const attempt = useRef(0);
  const [all, setAll] = useState(false);
  // Today in the phone's own calendar, not UTC's (the evening in Brazil is already tomorrow in UTC).
  const [today] = useState(() => toCalendarDate(new Date()));

  const path = { id: tripId ?? '' };
  const budget = useQuery({
    queryKey: ['budget', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data } = await api.GET('/v1/trips/{id}/budget', { params: { path } });
      if (!data) throw new Error('budget');
      return data;
    },
  });
  const expenses = useQuery({
    queryKey: ['expenses', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data } = await api.GET('/v1/trips/{id}/expenses', { params: { path } });
      if (!data) throw new Error('expenses');
      return data.expenses;
    },
  });
  const history = useQuery({
    queryKey: ['savings-history', tripId],
    enabled: !!tripId,
    queryFn: async () =>
      (await api.GET('/v1/trips/{id}/savings/history', { params: { path } })).data ?? null,
  });
  // The group card's own read: who can have paid.
  const group = useQuery({
    queryKey: ['group-money', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data } = await api.GET('/v1/trips/{id}/money', { params: { path } });
      if (!data) throw new Error('group-money');
      return data;
    },
  });

  if (!trip && !loading)
    return (
      <Screen title={t('title')}>
        {tripError ? (
          <Failed onRetry={() => void refetch()} />
        ) : (
          <>
            <Text variant="body" tone="secondary">
              {tb('noTrip')}
            </Text>
            <Button label={tb('goTrips')} onPress={() => router.push('/trips')} />
          </>
        )}
      </Screen>
    );
  const again = () =>
    Promise.all([
      budget.refetch(),
      expenses.refetch(),
      history.refetch(),
      group.refetch(),
      queryClient.invalidateQueries({ queryKey: ['miles', tripId] }),
    ]);
  const data = budget.data;
  if (!trip || !data)
    return (
      <Screen title={t('title')}>
        {trip && budget.error ? (
          <Failed onRetry={() => void again()} />
        ) : (
          <>
            <Skeleton height={190} />
            <Skeleton height={130} />
            <Skeleton height={200} />
          </>
        )}
      </Screen>
    );

  const canEdit = trip.role !== 'viewer';
  const currency = data.currency;
  const total = asMoney(data.total);
  const saved = asMoney(data.savings.saved);
  const monthly = chosen ?? asMoney(data.savings.monthly);
  const plan = livePlan({
    total,
    saved,
    monthly,
    startDate: trip.startDate ? toLocalDate(trip.startDate.slice(0, 10)) : null,
    today: toLocalDate(today),
  });
  const fmt = (value: Money) => formatMoney(value, locale, { precision: 'whole' });
  const exact = (value: Money) => formatMoney(value, locale);
  /** A chart value (major units) in the trip's currency, whole units. */
  const whole = (value: number) =>
    fmt(fromDecimal(value.toFixed(8), currency, { rounding: 'half-even' }));
  const step = monthlyStep(currency, total);
  const people = group.data && group.data.people.length > 1 ? group.data.people : [];
  // Newest first, so the one just added is in sight.
  const costs = [...(expenses.data ?? [])].reverse();
  const shown = all ? costs : costs.slice(0, FEW);

  const refresh = () =>
    Promise.all(
      ['budget', 'expenses', 'habit', 'checklist', 'group-money', 'savings-history'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, tripId] }),
      ),
    );

  const saveCost = async (cost: Cost | null, body: CostBody) => {
    attempt.current ||= Date.now();
    const result = await run<unknown>(
      'cost',
      () =>
        cost
          ? api.PUT('/v1/trips/{id}/expenses/{expenseId}', {
              params: { path: { ...path, expenseId: cost.id } },
              body,
            })
          : api.POST('/v1/trips/{id}/expenses', {
              params: { path },
              headers: { 'Idempotency-Key': `${attempt.current}-${answersKey(body)}` },
              body,
            }),
      // Said inside the sheet: the snackbar is under it.
      { quiet: true },
    );
    if (result.ok) {
      attempt.current = 0;
      show({ message: cost ? t('changed') : t('added') });
      void refresh();
    }
    return result;
  };

  const removeCost = async (cost: Cost) => {
    // The trip's own estimate comes back as the estimate, with its parts, not as one more cost.
    const back = {
      ...bodyOf(cost),
      ...(cost.guess
        ? {
            guess: true,
            ...(data.guess?.lines.length
              ? {
                  guessLines: data.guess.lines.map((line) => ({
                    category: line.category,
                    amount: line.amount.amount,
                  })),
                }
              : {}),
          }
        : {}),
    };
    const result = await run('remove', () =>
      api.DELETE('/v1/trips/{id}/expenses/{expenseId}', {
        params: { path: { ...path, expenseId: cost.id } },
      }),
    );
    if (!result.ok) return;
    show({
      message: `${t('removed')}: ${cost.description}`,
      action: {
        label: t('undo'),
        onPress: () =>
          void run('undo', () =>
            api.POST('/v1/trips/{id}/expenses', { params: { path }, body: back }),
          ).then(refresh),
      },
    });
    void refresh();
  };

  const guessNote = () => {
    if (!data.guess) return null;
    if (Number(data.guess.counted.amount) <= 0) return tb('guessCovered');
    if (costs.length < 2) return tb('guessNote');
    return tb('guessLeft', {
      counted: fmt(asMoney(data.guess.counted)),
      amount: fmt(asMoney(data.guess.amount)),
    });
  };
  const costDetail = (cost: Cost) => {
    const payer = people.find((p) => p.userId === cost.paidBy);
    return [
      t(`categories.${cost.category}`),
      t(`statuses.${cost.status}`),
      cost.fx ? exact(asMoney(cost.original)) : null,
      payer ? tb('paidByName', { name: payer.name }) : null,
      cost.guess ? guessNote() : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <Screen
      title={t('title')}
      onRefresh={again}
      footer={
        canEdit ? (
          <Button label={t('addCost')} icon="add" onPress={() => setSheet({ cost: null })} />
        ) : null
      }
    >
      {budget.error || expenses.error ? <OfflineNote onRetry={() => void again()} /> : null}

      <Answer
        plan={plan}
        monthly={monthly}
        estimated={data.byStatus.some(
          (s) => s.status === 'estimate' && Number(s.amount.amount) > 0,
        )}
        paid={data.byStatus.find((s) => s.status === 'paid')?.amount ?? null}
        fmt={fmt}
      />

      {plan.departed ? null : (
        <>
          <Text variant="heading" accessibilityRole="header">
            {t('plan')}
          </Text>
          <Group>
            <Monthly
              amount={fmt(monthly)}
              {...(canEdit
                ? {
                    onLess: () => chooseMonthly(stepped(monthly, step, -1)),
                    onMore: () => chooseMonthly(stepped(monthly, step, 1)),
                    onType: () => setSheet('monthly'),
                  }
                : {})}
            />
            <ListRow
              icon="budget"
              title={tb('savedLabel')}
              value={fmt(saved)}
              {...(canEdit ? { onPress: () => setSheet('saved') } : {})}
            />
          </Group>
          {trip.startDate ? null : (
            <StartDateField tripId={trip.id} startDate={null} readOnly={!canEdit} />
          )}
        </>
      )}

      <Text variant="heading" accessibilityRole="header">
        {t('costs')}
      </Text>
      {expenses.isPending ? <Skeleton height={120} /> : null}
      {expenses.data && costs.length === 0 ? (
        <Card>
          <Text variant="body" tone="secondary">
            {tb('noExpenses')}
          </Text>
        </Card>
      ) : null}
      {costs.length > 0 ? (
        <Group>
          {shown.map((cost) => (
            <ListRow
              key={cost.id}
              title={cost.description}
              detail={costDetail(cost)}
              value={fmt(asMoney(cost.inTripCurrency))}
              {...(canEdit ? { onPress: () => setSheet({ cost }) } : {})}
            />
          ))}
        </Group>
      ) : null}
      {costs.length > shown.length ? (
        <Button
          label={t('seeAll', { count: costs.length })}
          variant="secondary"
          onPress={() => setAll(true)}
        />
      ) : null}

      {costs.length > 0 ? (
        <>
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
          {history.data && !plan.departed ? (
            <SavingsChart
              history={history.data}
              budget={data}
              today={today}
              locale={locale}
              money={whole}
            />
          ) : null}
        </>
      ) : null}

      <GroupMoneyCard tripId={trip.id} />
      <MilesCard tripId={trip.id} />

      {sheet === 'monthly' ? (
        <AmountSheet
          title={t('askMonthly')}
          label={t('monthly')}
          value={monthly}
          onClose={() => setSheet(null)}
          onSave={async (amount) => {
            chooseMonthly(amount);
            return null;
          }}
        />
      ) : null}
      {sheet === 'saved' ? (
        <SavedSheet value={saved} onClose={() => setSheet(null)} save={saveSaved} />
      ) : null}
      {sheet !== null && typeof sheet === 'object' ? (
        <CostSheet
          cost={sheet.cost}
          tripCurrency={currency}
          stops={stops.data ?? []}
          people={people}
          onClose={() => setSheet(null)}
          onSave={(body) => saveCost(sheet.cost, body)}
          onRemove={(cost) => void removeCost(cost)}
        />
      ) : null}
    </Screen>
  );
}

function SavedSheet({
  value,
  onClose,
  save,
}: {
  value: Money;
  onClose: () => void;
  save: ReturnType<typeof useSavings>['saveSaved'];
}) {
  const t = useTranslations('mobile.budget');
  const tb = useTranslations('budgetPage');
  const tc = useTranslations('mobile.common');
  return (
    <AmountSheet
      title={t('askSaved')}
      label={tb('savedLabel')}
      value={value}
      onClose={onClose}
      onSave={async (amount) => {
        const result = await save(amount);
        return result.ok ? null : result.code ? tb('savingsError') : tc('offline');
      }}
    />
  );
}

/** The trip's cost, then one sentence: yes by when, or not yet and what it would take. */
function Answer({
  plan,
  monthly,
  estimated,
  paid,
  fmt,
}: {
  plan: SavingsPlan;
  monthly: Money;
  estimated: boolean;
  paid: { amount: string; currency: string } | null;
  fmt: (value: Money) => string;
}) {
  const t = useTranslations('mobile.budget');
  const tb = useTranslations('budgetPage');
  const theme = useTheme();
  const { locale } = useLocale();
  const total = fmt(plan.total);
  const month = plan.readyMonth ? formatYearMonth(plan.readyMonth, locale) : '';
  const late = plan.onTime === false;
  const [good, sentence] =
    plan.status === 'no-costs'
      ? [null, t('answerNoCosts')]
      : plan.departed
        ? [
            null,
            t('paidSoFar', {
              amount: fmt(asMoney(paid ?? { amount: '0', currency: plan.total.currency })),
              total,
            }),
          ]
        : plan.status === 'fully-saved'
          ? [true, `${tb('leadYes')} ${tb('restAlready')}`]
          : plan.readyMonth === null
            ? [null, tb('setMonthly')]
            : late
              ? [
                  false,
                  `${tb('leadNotYet')} ${
                    plan.monthlyNeeded
                      ? tb('restLate', { month, needed: fmt(plan.monthlyNeeded) })
                      : tb('restLateNoNeeded', { month })
                  }`,
                ]
              : [true, `${tb('leadYes')} ${tb('restYes', { month, amount: fmt(monthly) })}`];
  const progress = tb('progressText', {
    percent: Math.floor(plan.progressBasisPoints / 100),
    saved: fmt(plan.saved),
    total,
  });
  const toGo =
    plan.status !== 'saving' || plan.departed
      ? null
      : plan.monthsUntilDeparture !== null && plan.departure
        ? tb('subToGo', {
            left: fmt(plan.left),
            months: plan.monthsUntilDeparture,
            date: formatLocalDate(plan.departure, locale, { day: 'numeric', month: 'long' }),
          })
        : tb('subToGoNoDate', { left: fmt(plan.left) });
  return (
    <Card>
      <Text variant="label" tone="secondary">
        {t('total')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 }}>
        <Text variant="display">{total}</Text>
        {estimated ? (
          <Text variant="caption" tone="secondary">
            {t('estimate')}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {good === null ? null : (
          <View style={{ paddingTop: 1 }}>
            <Icon
              name={good ? 'check' : 'time'}
              size={20}
              color={good ? theme.color.savings : theme.color.warning}
            />
          </View>
        )}
        <Text variant="bodyStrong" accessibilityLiveRegion="polite" style={{ flex: 1 }}>
          {sentence}
        </Text>
      </View>
      {plan.status === 'no-costs' || plan.departed ? null : (
        <>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={progress}
            accessibilityValue={{ min: 0, max: 100, now: plan.progressBasisPoints / 100 }}
            style={{
              height: 10,
              borderRadius: 5,
              backgroundColor: theme.color.track,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                height: 10,
                borderRadius: 5,
                width: `${plan.progressBasisPoints / 100}%`,
                backgroundColor: theme.color.savings,
              }}
            />
          </View>
          <Text variant="label">{progress}</Text>
        </>
      )}
      {toGo ? (
        <Text variant="caption" tone="secondary">
          {toGo}
        </Text>
      ) : null}
    </Card>
  );
}

/** The monthly amount: a round step down or up, or tap the number to type it. */
function Monthly({
  amount,
  onLess,
  onMore,
  onType,
}: {
  amount: string;
  onLess?: () => void;
  onMore?: () => void;
  onType?: () => void;
}) {
  const t = useTranslations('mobile.budget');
  if (!onLess || !onMore || !onType) return <ListRow title={t('monthly')} value={amount} />;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <IconButton icon="minus" label={t('less')} onPress={onLess} />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${t('monthly')}: ${amount}`}
        accessibilityHint={t('askMonthly')}
        onPress={onType}
        containerStyle={{ flex: 1 }}
        style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text variant="caption" tone="secondary">
          {t('monthly')}
        </Text>
        <Text
          variant="title"
          accessibilityRole="none"
          style={{ textAlign: 'center', textDecorationLine: 'underline' }}
        >
          {amount}
        </Text>
      </PressableScale>
      <IconButton icon="add" label={t('more')} onPress={onMore} />
    </View>
  );
}
