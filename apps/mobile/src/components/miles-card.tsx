/**
 * Miles in the savings answer (ADR-0030): balances in five Brazilian programmes and how many go towards this trip;
 * the value shown is a researched range, an estimate. Same endpoints and strings (`miles`) as the web's Budget.
 */
import { formatMoney, fromDecimal } from '@globetrot/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Button } from './button';
import { Card } from './states';
import { Text } from './text';
import { TextField } from './text-field';

export function MilesCard({ tripId }: { tripId: string }) {
  const t = useTranslations('miles');
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, { balance?: string; onTrip?: string }>>({});
  const [note, setNote] = useState<string | null>(null);
  const miles = useQuery({
    queryKey: ['miles', tripId],
    queryFn: async () =>
      (await api.GET('/v1/trips/{id}/miles', { params: { path: { id: tripId } } })).data ?? null,
  });
  const data = miles.data;
  if (!data) return null;
  const fmt = (m: { amount: string; currency: string }) =>
    formatMoney(fromDecimal(m.amount, m.currency as never), locale, { precision: 'whole' });
  const whole = (text: string | undefined) =>
    text === undefined || text.trim() === ''
      ? null
      : Math.max(0, Math.round(Number(text.replace(/\D/g, '')) || 0));

  const save = async () => {
    let failed = false;
    for (const row of data.programs) {
      const draft = drafts[row.program];
      const balance = whole(draft?.balance);
      const onTrip = whole(draft?.onTrip);
      if (balance !== null)
        failed ||= Boolean(
          (
            await api.PUT('/v1/me/miles/{program}', {
              params: { path: { program: row.program } },
              body: { balance },
            })
          ).error,
        );
      if (onTrip !== null)
        failed ||= Boolean(
          (
            await api.PUT('/v1/trips/{id}/miles/{program}', {
              params: { path: { id: tripId, program: row.program } },
              body: { miles: onTrip },
            })
          ).error,
        );
    }
    setNote(failed ? t('error') : t('saved'));
    setDrafts({});
    await Promise.all(
      ['miles', 'budget', 'habit'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, tripId] }),
      ),
    );
  };

  return (
    <Card>
      <Text variant="heading">{t('title')}</Text>
      <Text variant="caption" tone="secondary">
        {t('intro')}
      </Text>
      {data.programs.map((row) => {
        const name = t(`programs.${row.program}` as never);
        return (
          <Card key={row.program}>
            <Text variant="bodyStrong">{name}</Text>
            <Text variant="caption" tone="secondary">
              {t('worth', { low: fmt(row.value.low), high: fmt(row.value.high) })}
            </Text>
            <TextField
              label={t('balanceOf', { program: name })}
              value={drafts[row.program]?.balance ?? ''}
              placeholder={String(row.balance)}
              keyboardType="number-pad"
              onChangeText={(v) =>
                setDrafts((d) => ({ ...d, [row.program]: { ...d[row.program], balance: v } }))
              }
            />
            <TextField
              label={t('onTripOf', { program: name })}
              value={drafts[row.program]?.onTrip ?? ''}
              placeholder={String(row.onTrip)}
              keyboardType="number-pad"
              onChangeText={(v) =>
                setDrafts((d) => ({ ...d, [row.program]: { ...d[row.program], onTrip: v } }))
              }
            />
          </Card>
        );
      })}
      <Button
        label={t('save')}
        variant="secondary"
        onPress={() => void save()}
        disabled={Object.keys(drafts).length === 0}
      />
      {note ? (
        <Text variant="label" tone="secondary" accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      <Text variant="caption" tone="tertiary">
        {t('note', { date: data.researchedOn, sources: data.sources.join(', ') })}
      </Text>
    </Card>
  );
}
