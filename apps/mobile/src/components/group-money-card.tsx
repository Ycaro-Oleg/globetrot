/**
 * Money between the people planning a shared trip (ADR-0025): each person's part, what they have set aside and
 * when they will have it, and your own savings. Hidden on a trip with one person. Same endpoints and strings
 * (`groupMoney`) as the web's Budget.
 */
import { formatMoney, fromDecimal } from '@globetrot/domain';
import { formatYearMonth } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Button } from './button';
import { Card } from './states';
import { Text } from './text';
import { TextField } from './text-field';

export function GroupMoneyCard({ tripId }: { tripId: string }) {
  const t = useTranslations('groupMoney');
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState('');
  const [monthly, setMonthly] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const money = useQuery({
    queryKey: ['group-money', tripId],
    queryFn: async () =>
      (await api.GET('/v1/trips/{id}/money', { params: { path: { id: tripId } } })).data ?? null,
  });
  const data = money.data;
  if (!data || data.people.length < 2) return null;
  const fmt = (m: { amount: string; currency: string }) =>
    formatMoney(fromDecimal(m.amount, m.currency as never), locale, { precision: 'whole' });
  const me = data.people.find((p) => p.you);

  const save = async () => {
    const { error } = await api.PUT('/v1/trips/{id}/money/me', {
      params: { path: { id: tripId } },
      body: {
        ...(saved.trim() ? { saved: saved.trim().replace(',', '.') } : {}),
        ...(monthly.trim() ? { monthly: monthly.trim().replace(',', '.') } : {}),
      },
    });
    setNote(error ? t('error') : t('saved'));
    await queryClient.invalidateQueries({ queryKey: ['group-money', tripId] });
  };

  return (
    <Card>
      <Text variant="heading">{t('title')}</Text>
      <Text variant="caption" tone="secondary">
        {data.custom ? t('custom') : t('equal', { count: data.people.length })}
      </Text>
      {data.people.map((p) => (
        <Text
          key={p.userId}
          variant="body"
          accessibilityLabel={`${p.you ? t('you', { name: p.name }) : p.name}: ${t('progress', { saved: fmt(p.saved), share: fmt(p.share) })}`}
        >
          {p.you ? t('you', { name: p.name }) : p.name} ·{' '}
          {t('progress', { saved: fmt(p.saved), share: fmt(p.share) })}
          {p.readyMonth ? ` · ${formatYearMonth(p.readyMonth, locale)}` : ''}
        </Text>
      ))}
      <Text variant="caption" tone="secondary">
        {t('group', { saved: fmt(data.group.saved), total: fmt(data.group.total) })}
      </Text>
      {me ? (
        <>
          <TextField
            label={t('mySaved')}
            value={saved}
            onChangeText={setSaved}
            keyboardType="decimal-pad"
            placeholder={me.saved.amount}
          />
          <TextField
            label={t('myMonthly')}
            value={monthly}
            onChangeText={setMonthly}
            keyboardType="decimal-pad"
            placeholder={me.monthly.amount}
          />
          <Button
            label={t('save')}
            variant="secondary"
            onPress={() => void save()}
            disabled={!saved.trim() && !monthly.trim()}
          />
          {note ? (
            <Text variant="label" tone="secondary" accessibilityLiveRegion="polite">
              {note}
            </Text>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
