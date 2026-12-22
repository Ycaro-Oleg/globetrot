/**
 * Pip on the phone (#239), optional like everywhere: ask in your own words, review the change list, tick what to
 * apply, apply, discard or undo. Pip only proposes; nothing changes until you apply. Same endpoints and strings as
 * the web's Pip page (`pipPage`). `/pip?idea=itinerary` writes one of the ideas in the box, never sends it.
 */
import { PIP_REQUEST_MAX } from '@globetrot/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Keyboard, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { Icon } from '../components/icon';
import { IconButton } from '../components/icon-button';
import { PressableScale } from '../components/pressable-scale';
import { ProposalCard } from '../components/proposal-card';
import { ReportAnswerSheet } from '../components/report-answer-sheet';
import { FieldError, Screen } from '../components/screen';
import { Sheet } from '../components/sheet';
import { useSnackbar } from '../components/snackbar';
import { Loading } from '../components/states';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { useClientConfig } from '../lib/client-config';
import { useLocale } from '../lib/i18n';
import {
  groupByDay,
  isPipIdea,
  PIP_IDEAS,
  pipFailure,
  type PipFailure,
  type Proposal,
} from '../lib/pip';
import { useBilling, useCurrentTrip, useDestinations } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';

/** The model has 60 s and its backup 30 s, so asking waits longer than any other call (as on the web). */
const ASK_TIMEOUT_MS = 120_000;
const STEPS = ['read', 'draft', 'check'] as const;

/** What Pip is doing while the answer is on its way: it can take most of a minute. */
function Thinking() {
  const t = useTranslations('pipPage');
  const theme = useTheme();
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 4000);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={{ gap: 8 }} accessible accessibilityLabel={t('asking')}>
      {STEPS.map((key, index) => (
        <View
          key={key}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            opacity: index > step ? 0.5 : 1,
          }}
        >
          <Icon
            name={index < step ? 'check' : index === step ? 'pip' : 'time'}
            size={18}
            color={theme.color.text}
          />
          <Text variant={index === step ? 'label' : 'caption'} style={{ flex: 1 }}>
            {t(`steps.${key}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** An answer with nothing to change has nothing to decide. */
const isWaiting = (proposal: Proposal | null | undefined): proposal is Proposal =>
  proposal?.status === 'proposed' && proposal.changes.length > 0;

export default function Pip() {
  const t = useTranslations('pipPage');
  const tm = useTranslations('mobile.pip');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const config = useClientConfig();
  const queryClient = useQueryClient();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const { idea } = useLocalSearchParams<{ idea?: string }>();
  const { trip, loading } = useCurrentTrip();
  const stops = useDestinations(trip?.id ?? null);
  const billing = useBilling();
  const key = ['pip-proposals', trip?.id ?? null];
  const answers = useQuery({
    queryKey: key,
    enabled: !!trip && config.features.pip,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/pip/proposals', {
        params: { path: { id: trip!.id } },
      });
      if (error || !data) throw new Error('pip-proposals');
      return data.proposals;
    },
  });
  const [request, setRequest] = useState(() => (isPipIdea(idea) ? t(`suggestions.${idea}`) : ''));
  /** The answer on screen; undefined opens on the last one when it still waits for a decision. */
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  /** What was ticked, on which answer. Every change starts ticked. */
  const [choice, setChoice] = useState<{ id: string; picked: ReadonlySet<number> } | null>(null);
  const [failure, setFailure] = useState<PipFailure | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<readonly string[]>([]);

  if (loading) return <Loading />;
  if (!trip || !config.features.pip)
    return (
      <Screen title={t('title')}>
        <Text variant="body" tone="secondary">
          {trip ? t('errors.SERVICE_UNAVAILABLE') : t('noTrip')}
        </Text>
        {trip ? null : <Button label={t('openTrips')} onPress={() => router.push('/trips')} />}
      </Screen>
    );

  const list = answers.data ?? [];
  const current =
    openId === undefined
      ? isWaiting(list[0])
        ? list[0]
        : null
      : (list.find((p) => p.id === openId) ?? null);
  const picked =
    current && choice?.id === current.id
      ? choice.picked
      : new Set(current?.changes.map((_, index) => index));
  const waiting = isWaiting(current);
  const byDay = groupByDay(current?.changes ?? []).some((group) => group.day !== null);
  const left = billing.data?.credits.total;
  const viewer = trip.role === 'viewer';
  const asking = busy === 'ask';

  const remember = (next: Proposal) =>
    queryClient.setQueryData<Proposal[]>(key, (old) => [
      next,
      ...(old ?? []).filter((p) => p.id !== next.id),
    ]);

  const ask = async () => {
    Keyboard.dismiss();
    setFailure(null);
    const result = await run(
      'ask',
      () =>
        api.POST('/v1/trips/{id}/pip/proposals', {
          params: { path: { id: trip.id } },
          body: { request: request.trim().slice(0, PIP_REQUEST_MAX) },
          signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
        }),
      { quiet: true },
    );
    void queryClient.invalidateQueries({ queryKey: ['billing'] });
    if (!result.ok || !result.data) {
      setFailure(result.ok ? 'UNKNOWN' : pipFailure(result.code));
      // The answer may have been written after the phone stopped waiting: then it is in the list.
      void answers.refetch();
      return;
    }
    remember(result.data);
    setOpenId(result.data.id);
    setChoice(null);
    setRequest('');
    AccessibilityInfo.announceForAccessibility(t('ready', { count: result.data.changes.length }));
  };

  const decide = async (proposal: Proposal, action: 'apply' | 'discard' | 'undo') => {
    const params = { path: { proposalId: proposal.id } };
    const result = await run(action, () =>
      action === 'apply'
        ? api.POST('/v1/pip/proposals/{proposalId}/apply', {
            params,
            body: { include: [...picked].sort((a, b) => a - b) },
          })
        : action === 'discard'
          ? api.POST('/v1/pip/proposals/{proposalId}/discard', { params })
          : api.POST('/v1/pip/proposals/{proposalId}/undo', { params }),
    );
    if (!result.ok || !result.data) {
      // Decided on another device, or too late to undo: show it as it is now.
      void answers.refetch();
      return;
    }
    const next = result.data;
    remember(next);
    setOpenId(action === 'apply' ? next.id : null);
    // The map, the days, the budget and the lists behind show what was applied or undone.
    if (action !== 'discard') void queryClient.invalidateQueries();
    show(
      action === 'apply'
        ? {
            message: t('applied', { count: next.applied.length }),
            action: { label: t('undo'), onPress: () => void decide(next, 'undo') },
          }
        : { message: t(action === 'undo' ? 'undone' : 'discarded') },
    );
  };

  const toggle = (index: number) => {
    const next = new Set(picked);
    if (!next.delete(index)) next.add(index);
    if (current) setChoice({ id: current.id, picked: next });
  };

  const seePlans = (
    <Button label={t('seePlans')} variant="ghost" onPress={() => router.push('/offer')} />
  );
  const spent = failure === 'OUT_OF_CREDITS' || failure === 'PLAN_REQUIRED';

  const askBox = viewer ? (
    <Text variant="body" tone="secondary">
      {tm('viewer')}
    </Text>
  ) : (
    <View style={{ gap: 12 }}>
      <TextField
        label={current ? tm('askAgain') : t('askLabel')}
        value={request}
        onChangeText={setRequest}
        multiline
        editable={!asking}
        maxLength={PIP_REQUEST_MAX}
        placeholder={t('placeholder')}
      />
      <View
        accessibilityLabel={t('suggestionsLabel')}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
      >
        {PIP_IDEAS.map((name) => (
          <PressableScale
            key={name}
            haptic="selection"
            disabled={asking}
            onPress={() => setRequest(t(`suggestions.${name}`))}
            accessibilityRole="button"
            accessibilityLabel={t(`suggestions.${name}`)}
            containerStyle={{ maxWidth: '100%' }}
            style={{
              minHeight: 48,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: theme.color.outline,
              backgroundColor: theme.color.card,
            }}
          >
            <Icon name="pip" size={16} color={theme.color.textSecondary} />
            <Text variant="label" style={{ flexShrink: 1 }}>
              {t(`suggestions.${name}`)}
            </Text>
          </PressableScale>
        ))}
      </View>
      {asking ? <Thinking /> : null}
      <Button
        label={asking ? t('asking') : t('ask')}
        // One coral action at a time: while an answer waits, that is "Apply".
        variant={waiting ? 'secondary' : 'primary'}
        onPress={() => void ask()}
        busy={asking}
        disabled={!request.trim() || (busy !== null && !asking)}
      />
      {failure ? (
        <View>
          <FieldError message={t(`errors.${failure}`)} />
          {spent ? seePlans : null}
        </View>
      ) : null}
      {left !== undefined && !spent ? (
        <View>
          <Text variant="label" tone="secondary">
            {t('creditsLeft', { count: left })}
          </Text>
          {left === 0 ? seePlans : null}
        </View>
      ) : null}
      <Text variant="caption" tone="secondary">
        {t('privacy')}
      </Text>
    </View>
  );

  return (
    <Screen
      // Another answer opens at its top, not where the last one was scrolled to.
      key={current?.id ?? 'ask'}
      title={t('title')}
      actions={
        <IconButton
          icon="time"
          variant="plain"
          label={tm('history')}
          onPress={() => setHistoryOpen(true)}
        />
      }
      footer={
        waiting && !viewer ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ flexGrow: 1 }}>
              <Button
                label={t('discard')}
                variant="secondary"
                onPress={() => void decide(current, 'discard')}
                busy={busy === 'discard'}
                disabled={busy !== null && busy !== 'discard'}
              />
            </View>
            <View style={{ flexGrow: 2 }}>
              <Button
                label={t('apply', { count: picked.size })}
                onPress={() => void decide(current, 'apply')}
                busy={busy === 'apply'}
                disabled={picked.size === 0 || (busy !== null && busy !== 'apply')}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      <Text variant="label" tone="secondary">
        {t('eyebrow', { trip: trip.title })}
      </Text>
      {current ? (
        <ProposalCard
          proposal={current}
          picked={picked}
          onToggle={toggle}
          stops={stops.data ?? []}
          busy={busy !== null || viewer}
        >
          {current.status === 'applied' ? (
            <View style={{ gap: 8 }}>
              <Text variant="label" tone="savings">
                {t('applied', { count: current.applied.length })}
              </Text>
              <Button
                label={t(byDay ? 'seeItinerary' : 'seeMap')}
                variant="secondary"
                icon={byDay ? 'days' : 'map'}
                onPress={() => router.push(byDay ? '/days' : '/board')}
              />
              {current.undoable ? (
                <Button
                  label={t('undo')}
                  variant="secondary"
                  icon="undo"
                  onPress={() => void decide(current, 'undo')}
                  busy={busy === 'undo'}
                />
              ) : null}
            </View>
          ) : null}
          {reported.includes(current.id) ? (
            <Text variant="label" tone="secondary" accessibilityLiveRegion="polite">
              {tm('reported')}
            </Text>
          ) : (
            <Button label={tm('report')} variant="ghost" onPress={() => setReporting(current.id)} />
          )}
        </ProposalCard>
      ) : (
        <Text variant="body" tone="secondary">
          {t('lead')}
        </Text>
      )}
      {askBox}

      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title={tm('history')}>
        {list.length === 0 ? (
          <Text variant="body" tone="secondary">
            {tm('historyEmpty')}
          </Text>
        ) : (
          <View>
            {list.map((proposal, i) => (
              <PressableScale
                key={proposal.id}
                accessibilityRole="button"
                onPress={() => {
                  setOpenId(proposal.id);
                  setHistoryOpen(false);
                }}
                style={{
                  minHeight: 56,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 10,
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: theme.color.hairline,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="body" numberOfLines={2}>
                    {proposal.request}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {t(`statuses.${proposal.status}`)}
                    {' · '}
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(proposal.createdAt))}
                  </Text>
                </View>
                <Icon name="next" size={18} color={theme.color.textTertiary} />
              </PressableScale>
            ))}
          </View>
        )}
      </Sheet>
      <ReportAnswerSheet
        proposalId={reporting}
        onClose={() => setReporting(null)}
        onSent={(id) => {
          setReported((ids) => [...ids, id]);
          show({ message: tm('reported') });
        }}
      />
    </Screen>
  );
}
