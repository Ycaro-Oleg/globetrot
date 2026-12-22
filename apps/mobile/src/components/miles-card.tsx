/**
 * Miles in the savings answer (ADR-0030): balances in five Brazilian programmes and how many go towards this trip;
 * the value shown is a researched range, an estimate. One programme at a time, in a sheet. Same endpoints and strings
 * (`miles`) as the web's Budget.
 */
import { formatMoney, fromDecimal } from '@globetrot/domain';
import { formatLocalDate } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { Group, ListRow } from './list-row';
import { Sheet } from './sheet';
import { useSnackbar } from './snackbar';
import { Text } from './text';
import { TextField } from './text-field';

const whole = (text: string) => Math.round(Number(text.replace(/\D/g, '')) || 0);
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export function MilesCard({ tripId }: { tripId: string }) {
  const t = useTranslations('miles');
  const th = useTranslations('mobile.home');
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [balance, setBalance] = useState('');
  const [onTrip, setOnTrip] = useState('');
  const [failed, setFailed] = useState(false);
  const miles = useQuery({
    queryKey: ['miles', tripId],
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/miles', {
        params: { path: { id: tripId } },
      });
      if (error || !data) throw new Error('miles');
      return data;
    },
  });
  const data = miles.data;
  if (!data) return null;
  const fmt = (m: { amount: string; currency: string }) =>
    formatMoney(fromDecimal(m.amount, m.currency), locale, { precision: 'whole' });
  const nameOf = (program: string) => t(`programs.${program}` as 'programs.smiles');
  const row = data.programs.find((entry) => entry.program === editing);

  const save = async () => {
    if (!row) return;
    setFailed(false);
    // The balance first: the trip cannot use more than there is. The sheet covers the snackbar, so it says failures.
    const first = await run(
      'miles',
      () =>
        api.PUT('/v1/me/miles/{program}', {
          params: { path: { program: row.program } },
          body: { balance: whole(balance) },
        }),
      { quiet: true },
    );
    const second =
      first.ok &&
      (await run(
        'miles',
        () =>
          api.PUT('/v1/trips/{id}/miles/{program}', {
            params: { path: { id: tripId, program: row.program } },
            body: { miles: whole(onTrip) },
          }),
        { quiet: true },
      ));
    if (second && second.ok) {
      setEditing(null);
      show({ message: t('saved') });
    } else setFailed(true);
    await Promise.all(
      ['miles', 'budget', 'habit'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, tripId] }),
      ),
    );
  };

  return (
    <View style={{ gap: 8 }}>
      <Text variant="heading" accessibilityRole="header">
        {t('title')}
      </Text>
      <Text variant="caption" tone="secondary">
        {t('intro')}
      </Text>
      <Group>
        {data.programs.map((entry) => (
          <ListRow
            key={entry.program}
            title={nameOf(entry.program)}
            detail={
              entry.balance > 0
                ? `${th('milesSummary', { balance: entry.balance, onTrip: entry.onTrip })}. ${t('worth', { low: fmt(entry.value.low), high: fmt(entry.value.high) })}`
                : t('add')
            }
            onPress={() => {
              setBalance(entry.balance > 0 ? String(entry.balance) : '');
              setOnTrip(entry.onTrip > 0 ? String(entry.onTrip) : '');
              setFailed(false);
              setEditing(entry.program);
            }}
          />
        ))}
      </Group>
      <Text variant="caption" tone="tertiary">
        {t('note', {
          date: isDay(data.researchedOn)
            ? formatLocalDate(data.researchedOn, locale)
            : data.researchedOn,
          sources: data.sources.join(', '),
        })}
      </Text>
      <Sheet
        open={row !== undefined}
        onClose={() => setEditing(null)}
        title={row ? nameOf(row.program) : t('title')}
        footer={<Button label={t('save')} busy={busy === 'miles'} onPress={() => void save()} />}
      >
        <TextField
          label={t('balance')}
          value={balance}
          onChangeText={setBalance}
          keyboardType="number-pad"
          selectTextOnFocus
        />
        <TextField
          label={t('onTrip')}
          value={onTrip}
          onChangeText={setOnTrip}
          keyboardType="number-pad"
          selectTextOnFocus
          error={failed ? t('error') : null}
        />
      </Sheet>
    </View>
  );
}
