/**
 * Money between the people planning a shared trip (ADR-0025): each person's part, what they have set aside and
 * when they will have it, and your own savings. Hidden on a trip with one person. Same endpoints and strings
 * (`groupMoney`) as the web's Budget.
 */
import { formatMoney, fromDecimal, toDecimalString } from '@globetrot/domain';
import { formatYearMonth } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { typedAmount } from '../lib/amounts';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { Sheet } from './sheet';
import { useSnackbar } from './snackbar';
import { Card } from './states';
import { Text } from './text';
import { TextField } from './text-field';

type Money = { amount: string; currency: string };

export function GroupMoneyCard({ tripId }: { tripId: string }) {
  const t = useTranslations('groupMoney');
  const th = useTranslations('mobile.home');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState('');
  const [monthly, setMonthly] = useState('');
  const [problems, setProblems] = useState<{ saved?: string; monthly?: string }>({});
  const money = useQuery({
    queryKey: ['group-money', tripId],
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/money', {
        params: { path: { id: tripId } },
      });
      if (error || !data) throw new Error('group-money');
      return data;
    },
  });
  const data = money.data;
  if (!data || data.people.length < 2) return null;
  const fmt = (m: Money) =>
    formatMoney(fromDecimal(m.amount, m.currency), locale, { precision: 'whole' });
  const me = data.people.find((p) => p.you);

  const typed = (m: Money) => {
    const text = m.amount.replace(/\.00$/, '');
    return locale === 'pt-BR' ? text.replace('.', ',') : text;
  };
  const edit = () => {
    if (!me) return;
    setSaved(typed(me.saved));
    setMonthly(typed(me.monthly));
    setProblems({});
    setOpen(true);
  };
  const save = async () => {
    if (!me) return;
    const amounts = {
      saved: typedAmount(saved.trim() || '0', me.saved.currency),
      monthly: typedAmount(monthly.trim() || '0', me.monthly.currency),
    };
    if (!amounts.saved || !amounts.monthly) {
      setProblems({
        ...(amounts.saved ? {} : { saved: th('amountError') }),
        ...(amounts.monthly ? {} : { monthly: th('amountError') }),
      });
      return;
    }
    const body = {
      saved: toDecimalString(amounts.saved),
      monthly: toDecimalString(amounts.monthly),
    };
    // The sheet covers the snackbar, so a failure is said under the field.
    const { ok } = await run(
      'money',
      () => api.PUT('/v1/trips/{id}/money/me', { params: { path: { id: tripId } }, body }),
      { quiet: true },
    );
    if (!ok) return setProblems({ monthly: t('error') });
    setOpen(false);
    show({ message: t('saved') });
    await Promise.all(
      ['group-money', 'budget', 'habit', 'savings-history'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, tripId] }),
      ),
    );
  };

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="heading" accessibilityRole="header">
          {t('title')}
        </Text>
        <Text variant="caption" tone="secondary">
          {data.custom ? t('custom') : t('equal', { count: data.people.length })}
        </Text>
      </View>
      {data.people.map((p) => {
        const name = p.you ? t('you', { name: p.name }) : p.name;
        const progress = t('progress', { saved: fmt(p.saved), share: fmt(p.share) });
        const ready = p.readyMonth ? formatYearMonth(p.readyMonth, locale) : null;
        const part = Math.min(1, Number(p.saved.amount) / Math.max(1, Number(p.share.amount)));
        return (
          <View
            key={p.userId}
            accessible
            accessibilityLabel={[name, progress, ready].filter(Boolean).join(', ')}
            style={{ gap: 6, paddingVertical: 4 }}
          >
            <Text variant="bodyStrong">{name}</Text>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.color.track }}>
              <View
                style={{
                  width: `${Math.round(part * 100)}%`,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: theme.color.savings,
                }}
              />
            </View>
            <Text variant="caption" tone="secondary">
              {ready ? `${progress} · ${ready}` : progress}
            </Text>
          </View>
        );
      })}
      <Text variant="body">
        {t('group', { saved: fmt(data.group.saved), total: fmt(data.group.total) })}
      </Text>
      {me ? <Button label={th('myMoney')} variant="secondary" onPress={edit} /> : null}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={th('myMoney')}
        footer={<Button label={t('save')} busy={busy === 'money'} onPress={() => void save()} />}
      >
        <TextField
          label={`${t('mySaved')} (${data.group.saved.currency})`}
          value={saved}
          onChangeText={setSaved}
          keyboardType="decimal-pad"
          selectTextOnFocus
          error={problems.saved ?? null}
        />
        <TextField
          label={`${t('myMonthly')} (${data.group.saved.currency})`}
          value={monthly}
          onChangeText={setMonthly}
          keyboardType="decimal-pad"
          selectTextOnFocus
          error={problems.monthly ?? null}
        />
      </Sheet>
    </Card>
  );
}
