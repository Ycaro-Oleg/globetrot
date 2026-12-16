/**
 * Pip on the phone (#239), optional like everywhere: ask in your own words, review the change list, tick what to
 * apply, apply, discard or undo. Pip only proposes; nothing changes until you apply. Same endpoints and strings as
 * the web's Pip page (`pipPage`). Allows 90 s for an answer (the model has 60 s and a backup 30 s).
 */
import { formatMoney, fromDecimal } from '@globetrot/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { PressableScale } from '../components/pressable-scale';
import { FieldError, Screen } from '../components/screen';
import { Card, Failed, Loading } from '../components/states';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { problemCode } from '../lib/api';
import { useClientConfig } from '../lib/client-config';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip, useDestinations } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

type Proposal = {
  id: string;
  summary: string;
  currency: string;
  changes: Record<string, unknown>[];
  status: 'proposed' | 'applied' | 'discarded' | 'undone';
  applied: number[];
  undoable: boolean;
};

export default function Pip() {
  const t = useTranslations('pipPage');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const config = useClientConfig();
  const queryClient = useQueryClient();
  const { trip, loading } = useCurrentTrip();
  const stops = useDestinations(trip?.id ?? null);
  const [request, setRequest] = useState('');
  const [current, setCurrent] = useState<Proposal | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const billing = useQuery({
    queryKey: ['billing'],
    queryFn: async () => (await api.GET('/v1/me/billing')).data ?? null,
  });

  if (loading) return <Loading />;
  if (!trip) return <Failed onRetry={() => undefined} />;
  // Pip is behind its feature flag, like on the web.
  if (!config.features.pip)
    return (
      <Screen>
        <Text variant="body" tone="secondary">
          {t('noTrip')}
        </Text>
      </Screen>
    );

  const stopName = (id: string) => stops.data?.find((s) => s.id === id)?.name ?? id;
  const money = (amount: string, currency: string) =>
    formatMoney(fromDecimal(amount, currency as never), locale, { precision: 'whole' });
  const label = (c: Record<string, unknown>): string => {
    const text = (key: string, values: Record<string, string | number>) =>
      t(`change.${key}` as never, values as never);
    switch (c.kind) {
      case 'addStop':
        return text('addStop', { name: String(c.name), nights: Number(c.nights) });
      case 'removeStop':
        return text('removeStop', { stop: stopName(String(c.stopId)) });
      case 'setNights':
        return text('setNights', { stop: stopName(String(c.stopId)), nights: Number(c.nights) });
      case 'reorder':
        return text('reorder', { order: (c.order as string[]).map(stopName).join(' → ') });
      case 'addPlace':
        return typeof c.day === 'number'
          ? text('addPlaceDay', {
              name: String(c.name),
              stop: stopName(String(c.stopId)),
              day: c.day,
            })
          : text('addPlace', { name: String(c.name), stop: stopName(String(c.stopId)) });
      case 'addSpot':
        return text('addSpot', { name: String(c.name), stop: stopName(String(c.stopId)) });
      case 'addChecklistItem':
        return text('addChecklistItem', {
          group: t(`groups.${String(c.group)}` as never),
          label: String(c.label),
        });
      case 'addExpense':
        return text('addExpense', { description: String(c.description) });
      case 'setMonthly':
        return text('setMonthly', {
          amount: money(
            String((c.amount as { amount: string }).amount ?? c.amount),
            current?.currency ?? 'USD',
          ),
        });
      default:
        return String(c.kind);
    }
  };

  const ask = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    const { data, error: failure } = await api
      .POST('/v1/trips/{id}/pip/proposals', {
        params: { path: { id: trip.id } },
        body: { request: request.trim() },
        signal: AbortSignal.timeout(90_000),
      })
      .catch(() => ({ data: undefined, error: { code: 'UNKNOWN' } }));
    setBusy(false);
    if (!data) {
      const code = problemCode(failure) ?? 'UNKNOWN';
      return setError(t(`errors.${code}` as never, {} as never) || t('errors.UNKNOWN'));
    }
    const proposal = data as unknown as Proposal;
    setCurrent(proposal);
    setPicked(new Set(proposal.changes.map((_, i) => i)));
    setRequest('');
    void queryClient.invalidateQueries({ queryKey: ['billing'] });
  };

  const decide = async (action: 'apply' | 'discard' | 'undo') => {
    if (!current) return;
    setBusy(true);
    const path = `/v1/pip/proposals/{proposalId}/${action}` as const;
    const { data } = await api
      .POST(path, {
        params: { path: { proposalId: current.id } },
        ...(action === 'apply' ? { body: { include: [...picked].sort((a, b) => a - b) } } : {}),
      } as never)
      .catch(() => ({ data: undefined }));
    setBusy(false);
    if (!data) return setError(t('errors.UNKNOWN'));
    const next = data as unknown as Proposal;
    setCurrent(next);
    setStatus(
      action === 'apply'
        ? t('applied', { count: next.applied.length })
        : action === 'undo'
          ? t('undone')
          : t('discarded'),
    );
    await Promise.all(
      ['destinations', 'budget', 'checklist', 'expenses', 'habit'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  };

  const left = billing.data?.credits.total;

  return (
    <Screen>
      <Text variant="display">{t('title')}</Text>
      <Text variant="body" tone="secondary">
        {t('lead')}
      </Text>
      <TextField
        label={t('askLabel')}
        value={request}
        onChangeText={setRequest}
        multiline
        maxLength={500}
        placeholder={t('placeholder')}
      />
      <Button
        label={busy && !current ? t('asking') : t('ask')}
        onPress={() => void ask()}
        busy={busy}
        disabled={!request.trim()}
      />
      {left !== undefined ? (
        <Text variant="caption" tone="secondary">
          {t('creditsLeft', { count: left })}
        </Text>
      ) : null}
      <FieldError message={error} />

      {current ? (
        <Card>
          <Text variant="label" tone="secondary">
            {t('ready')}
          </Text>
          <Text variant="body">{current.summary || t('noSummary')}</Text>
          {current.changes.length === 0 ? (
            <Text variant="body" tone="secondary">
              {t('noChanges')}
            </Text>
          ) : null}
          {current.changes.map((change, index) => {
            const on =
              current.status === 'proposed' ? picked.has(index) : current.applied.includes(index);
            return (
              <PressableScale
                key={index}
                disabled={current.status !== 'proposed'}
                haptic="selection"
                accessibilityRole="checkbox"
                accessibilityLabel={label(change)}
                accessibilityState={{ checked: on, disabled: current.status !== 'proposed' }}
                onPress={() =>
                  setPicked((p) => {
                    const n = new Set(p);
                    if (n.has(index)) n.delete(index);
                    else n.add(index);
                    return n;
                  })
                }
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: theme.color.text,
                    backgroundColor: on ? theme.color.text : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {on ? (
                    <Text variant="caption" tone="onPrimary">
                      ✓
                    </Text>
                  ) : null}
                </View>
                <Text variant="body" style={{ flex: 1 }}>
                  {label(change)}
                </Text>
              </PressableScale>
            );
          })}
          <Text variant="caption" tone="tertiary">
            {t('estimate')}
          </Text>
          {current.status === 'proposed' ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button
                  label={t('discard')}
                  variant="secondary"
                  onPress={() => void decide('discard')}
                  busy={busy}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label={t('apply', { count: picked.size })}
                  onPress={() => void decide('apply')}
                  disabled={picked.size === 0}
                  busy={busy}
                />
              </View>
            </View>
          ) : null}
          {current.status === 'applied' && current.undoable ? (
            <Button
              label={t('undo')}
              variant="secondary"
              onPress={() => void decide('undo')}
              busy={busy}
            />
          ) : null}
          {status ? (
            <Text variant="label" tone="savings" accessibilityLiveRegion="polite">
              {status}
            </Text>
          ) : null}
        </Card>
      ) : null}
      <Text variant="caption" tone="tertiary">
        {t('disclaimer')}
      </Text>
    </Screen>
  );
}
