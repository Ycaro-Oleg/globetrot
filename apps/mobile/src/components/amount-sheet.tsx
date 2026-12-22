import { minorUnitExponent, toDecimalString, type Money } from '@globetrot/domain';
import type { SupportedLocale } from '@globetrot/i18n';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { typedAmount } from '../lib/amounts';
import { useLocale } from '../lib/i18n';
import { Button } from './button';
import { Sheet } from './sheet';
import { TextField } from './text-field';

/** An amount as a person would type it: "1500", "49,90". */
export function plainAmount(value: Money, locale: SupportedLocale): string {
  const text = toDecimalString(value);
  const short = minorUnitExponent(value.currency) > 0 ? text.replace(/\.0+$/, '') : text;
  return locale === 'pt-BR' ? short.replace('.', ',') : short;
}

/** One amount to type (the monthly plan, what is already saved). `onSave` answers with what went wrong, or null. */
export function AmountSheet({
  title,
  label,
  value,
  onClose,
  onSave,
}: {
  title: string;
  label: string;
  value: Money;
  onClose: () => void;
  onSave: (amount: Money) => Promise<string | null>;
}) {
  const t = useTranslations('mobile.budget');
  const tc = useTranslations('mobile.common');
  const { locale } = useLocale();
  const [text, setText] = useState(value.amountMinor === 0n ? '' : plainAmount(value, locale));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const amount = typedAmount(text, value.currency);
    if (!amount) return setError(t('numberInvalid'));
    setBusy(true);
    const problem = await onSave(amount);
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={<Button label={tc('save')} busy={busy} onPress={() => void save()} />}
    >
      <TextField
        label={`${label} (${value.currency})`}
        value={text}
        onChangeText={(next) => {
          setText(next);
          setError(null);
        }}
        keyboardType="decimal-pad"
        autoFocus
        selectTextOnFocus
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        error={error}
      />
    </Sheet>
  );
}
