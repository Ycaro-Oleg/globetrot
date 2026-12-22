/**
 * Adding a cost and changing one: what it is, how much, the category, how sure it is and, on a shared trip, who paid.
 * A cost in another currency takes the rate the person types, kept with the cost. What is wrong is said next to it.
 */
import {
  convert,
  currencyOfCountry,
  EXPENSE_CATEGORIES,
  EXPENSE_DESCRIPTION_MAX_LENGTH,
  EXPENSE_STATUSES,
  exchangeRate,
  formatMoney,
  isCurrencyCode,
  toCurrencyCode,
  toDecimalString,
  type ExpenseCategory,
  type ExpenseStatus,
} from '@globetrot/domain';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { asMoney, typedAmount, typedRate } from '../lib/amounts';
import { useLocale } from '../lib/i18n';
import type { ActionResult } from '../lib/use-action';
import { plainAmount } from './amount-sheet';
import { Button } from './button';
import { ChoiceChips } from './choice-chips';
import { FieldError } from './screen';
import { Sheet } from './sheet';
import { Text } from './text';
import { TextField } from './text-field';

export interface Cost {
  readonly id: string;
  readonly description: string;
  readonly category: ExpenseCategory;
  readonly status: ExpenseStatus;
  readonly original: { readonly amount: string; readonly currency: string };
  readonly inTripCurrency: { readonly amount: string; readonly currency: string };
  readonly fx: { readonly rate: string; readonly asOf: string } | null;
  readonly guess: boolean;
  readonly paidBy: string | null;
  readonly destinationId: string | null;
}

export interface CostBody {
  description: string;
  category: ExpenseCategory;
  status: ExpenseStatus;
  amount: string;
  currency: string;
  fxRate?: string;
  fxAsOf?: string;
  paidBy: string | null;
  destinationId: string | null;
}

/** A cost as the API takes it, to put one back after removing it. */
export const bodyOf = (cost: Cost): CostBody => ({
  description: cost.description,
  category: cost.category,
  status: cost.status,
  amount: cost.original.amount,
  currency: cost.original.currency,
  ...(cost.fx ? { fxRate: cost.fx.rate, fxAsOf: cost.fx.asOf.slice(0, 10) } : {}),
  paidBy: cost.paidBy,
  destinationId: cost.destinationId,
});

type Problem = { field: 'description' | 'amount' | 'currency' | 'rate' | 'form'; text: string };

export function CostSheet({
  cost,
  tripCurrency,
  stops,
  people,
  onClose,
  onSave,
  onRemove,
}: {
  /** The one being changed; null adds a new one. */
  cost: Cost | null;
  tripCurrency: string;
  stops: readonly { id: string; name: string; countryCode?: string | null }[];
  /** Who can have paid, on a trip with more than one person. */
  people: readonly { userId: string; name: string }[];
  onClose: () => void;
  onSave: (body: CostBody) => Promise<ActionResult<unknown>>;
  onRemove: (cost: Cost) => void;
}) {
  const t = useTranslations('mobile.budget');
  const tb = useTranslations('budgetPage');
  const tc = useTranslations('mobile.common');
  const { locale } = useLocale();
  const [description, setDescription] = useState(cost?.description ?? '');
  const [amount, setAmount] = useState(cost ? plainAmount(asMoney(cost.original), locale) : '');
  const [currency, setCurrency] = useState(cost?.original.currency ?? tripCurrency);
  const [rate, setRate] = useState(
    cost?.fx ? (locale === 'pt-BR' ? cost.fx.rate.replace('.', ',') : cost.fx.rate) : '',
  );
  const [category, setCategory] = useState<ExpenseCategory>(cost?.category ?? 'other');
  const [status, setStatus] = useState<ExpenseStatus>(cost?.status ?? 'estimate');
  const [paidBy, setPaidBy] = useState<string | null>(cost?.paidBy ?? null);
  const [stop, setStop] = useState<string | null>(cost?.destinationId ?? null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  // The trip's currency, the ones used where it goes, then the two most used; any other is typed.
  const offered = [
    ...new Set([
      tripCurrency,
      ...stops.map((s) => currencyOfCountry(s.countryCode)).filter((c) => c !== null),
      'USD',
      'EUR',
    ]),
  ].slice(0, 6);
  const [other, setOther] = useState(!offered.includes(currency));
  const foreign = currency !== tripCurrency;
  const typed = isCurrencyCode(currency) ? typedAmount(amount, currency) : null;
  const typedFx = typedRate(rate);
  const preview = (() => {
    if (!typed || !foreign || !typedFx) return null;
    try {
      const { converted } = convert(
        typed,
        exchangeRate({
          id: 'preview',
          base: currency,
          quote: toCurrencyCode(tripCurrency),
          rate: typedFx,
          source: 'typed',
          asOf: new Date(),
        }),
      );
      return formatMoney(converted, locale);
    } catch {
      return null;
    }
  })();
  const errorOf = (field: Problem['field']) => (problem?.field === field ? problem.text : null);

  const save = async () => {
    const fail = (field: Problem['field'], text: string) => setProblem({ field, text });
    if (!description.trim()) return fail('description', t('nameMissing'));
    if (!isCurrencyCode(currency)) return fail('currency', t('currencyInvalid'));
    if (!typed || typed.amountMinor <= 0n) return fail('amount', t('amountInvalid'));
    if (foreign && !typedFx) return fail('rate', tb('rateRequired', { currency: tripCurrency }));
    setProblem(null);
    setBusy(true);
    const kept = cost?.fx?.rate === typedFx ? cost?.fx?.asOf.slice(0, 10) : undefined;
    const result = await onSave({
      description: description.trim(),
      category,
      status,
      amount: toDecimalString(typed),
      currency,
      // The day of a rate stays with it until the rate changes.
      ...(foreign && typedFx ? { fxRate: typedFx, ...(kept ? { fxAsOf: kept } : {}) } : {}),
      paidBy,
      destinationId: stop,
    });
    setBusy(false);
    if (result.ok) onClose();
    else fail('form', result.code ? tb('expenseError') : tc('offline'));
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={cost ? t('editCost') : t('addCost')}
      footer={
        <View style={{ gap: 8 }}>
          <FieldError message={errorOf('form')} />
          <Button label={cost ? tc('save') : t('add')} busy={busy} onPress={() => void save()} />
        </View>
      }
    >
      <TextField
        label={t('description')}
        placeholder={tb('descPlaceholder')}
        value={description}
        onChangeText={setDescription}
        maxLength={EXPENSE_DESCRIPTION_MAX_LENGTH}
        error={errorOf('description')}
      />
      <TextField
        label={`${t('amount')} (${currency})`}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={errorOf('amount')}
      />
      <ChoiceChips
        label={t('currency')}
        value={other ? null : currency}
        onChange={(code) => {
          setOther(code === null);
          setCurrency(code ?? '');
        }}
        options={[
          ...offered.map((code) => ({ value: code as string | null, label: code })),
          { value: null as string | null, label: t('otherCurrency') },
        ]}
      />
      {other ? (
        <TextField
          label={t('currencyCode')}
          value={currency}
          onChangeText={(next) => setCurrency(next.toUpperCase().slice(0, 3))}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="GBP"
          error={errorOf('currency')}
        />
      ) : null}
      {foreign && isCurrencyCode(currency) ? (
        <TextField
          label={t('rateLabel', { currency, trip: tripCurrency })}
          value={rate}
          onChangeText={setRate}
          keyboardType="decimal-pad"
          error={errorOf('rate')}
          {...(preview ? { hint: tb('preview', { amount: preview }) } : {})}
        />
      ) : null}
      <ChoiceChips
        label={t('category')}
        value={category}
        onChange={setCategory}
        options={EXPENSE_CATEGORIES.map((value) => ({ value, label: t(`categories.${value}`) }))}
      />
      {category === 'stay' && stops.length > 0 ? (
        <>
          <ChoiceChips
            label={tb('stop')}
            value={stop}
            onChange={setStop}
            options={[
              { value: null as string | null, label: tb('stopNone') },
              ...stops.map((s) => ({ value: s.id as string | null, label: s.name })),
            ]}
          />
          <Text variant="caption" tone="secondary">
            {tb('stopHelp')}
          </Text>
        </>
      ) : null}
      <ChoiceChips
        label={t('status')}
        value={status}
        onChange={setStatus}
        options={EXPENSE_STATUSES.map((value) => ({ value, label: t(`statuses.${value}`) }))}
      />
      <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
        {tb(`statusHelp.${status}`)}
      </Text>
      {people.length > 1 ? (
        <ChoiceChips
          label={tb('paidBy')}
          value={paidBy}
          onChange={setPaidBy}
          options={[
            { value: null as string | null, label: tb('paidByNobody') },
            ...people.map((p) => ({ value: p.userId as string | null, label: p.name })),
          ]}
        />
      ) : null}
      {cost ? (
        <Button
          label={t('removeCost')}
          icon="remove"
          variant="secondary"
          onPress={() => {
            onClose();
            onRemove(cost);
          }}
        />
      ) : null}
    </Sheet>
  );
}
