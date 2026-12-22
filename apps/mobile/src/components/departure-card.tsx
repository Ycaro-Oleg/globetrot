/**
 * Until departure (ADR-0044, #307): what to buy and do, each step with a suggested date counted back from the trip's
 * first day; tick a step when it is done. The free plan gets what is done and the next step, and a line about the
 * rest. Same endpoints and strings (`departure`) as the web's trip page. The saved copy shows it offline too.
 */
import { formatLocalDate } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { Icon } from './icon';
import { PressableScale } from './pressable-scale';
import { Card } from './states';
import { Text } from './text';

/** Steps shown before "See more". */
const SHOWN = 3;

type StepKey =
  | 'passport'
  | 'entryRules'
  | 'flights'
  | 'stays'
  | 'vaccines'
  | 'insurance'
  | 'cards'
  | 'transfers'
  | 'esim'
  | 'documents'
  | 'packing'
  | 'checkin'
  | 'offline';
type Step = { key: StepKey; dueOn: string; done: boolean; due: boolean };

export function DepartureCard({
  tripId,
  canEdit = true,
  owner = true,
}: {
  tripId: string;
  canEdit?: boolean;
  /** The pass is the owner's to buy. */
  owner?: boolean;
}) {
  const t = useTranslations('departure');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [all, setAll] = useState(false);
  const { run } = useAction();
  const plan = useQuery({
    queryKey: ['departure', tripId],
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/departure', {
        params: { path: { id: tripId } },
      });
      if (error || !data) throw new Error('departure');
      return data;
    },
  });
  const data = plan.data;
  if (!data || (data.startDate && data.total === 0)) return null;

  const left = data.steps.filter((step) => !step.done);
  const done = data.steps.filter((step) => step.done);
  const shown = all ? [...left, ...done] : left.slice(0, SHOWN);
  const more = left.length + done.length - shown.length;

  const toggle = async (step: Step) => {
    const key = ['departure', tripId];
    // The tick answers the tap at once; it goes back if the server did not take it.
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData<typeof data>(key, {
      ...data,
      steps: data.steps.map((s) => (s.key === step.key ? { ...s, done: !step.done } : s)),
    });
    const result = await run(step.key, () =>
      api.PUT('/v1/trips/{id}/departure/{step}', {
        params: { path: { id: tripId, step: step.key } },
        body: { done: !step.done },
      }),
    );
    if (result.ok && result.data) queryClient.setQueryData(key, result.data);
    else {
      queryClient.setQueryData<typeof data>(
        key,
        (now) =>
          now && {
            ...now,
            steps: now.steps.map((s) => (s.key === step.key ? { ...s, done: step.done } : s)),
          },
      );
    }
  };

  const when = (step: Step) =>
    step.done
      ? t('done')
      : step.due
        ? t('now')
        : t('by', {
            date: formatLocalDate(step.dueOn, locale, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }),
          });

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="heading" accessibilityRole="header">
          {t('title')}
        </Text>
        {data.startDate ? (
          <Text variant="caption" tone="secondary">
            {t('progress', { done: done.length, total: data.total })}
          </Text>
        ) : null}
      </View>
      {!data.startDate ? (
        <>
          <Text variant="body" tone="secondary">
            {t('noDate')}
          </Text>
          {canEdit ? (
            <Button label={t('setDate')} variant="secondary" onPress={() => router.push('/days')} />
          ) : null}
        </>
      ) : (
        <>
          {left.length === 0 ? <Text variant="body">{t('allDone')}</Text> : null}
          {shown.map((step) => (
            <PressableScale
              key={step.key}
              haptic="selection"
              disabled={!canEdit}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: step.done, disabled: !canEdit }}
              accessibilityLabel={`${t(`steps.${step.key}.title`)}, ${when(step)}`}
              onPress={() => void toggle(step)}
              style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 48 }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  marginTop: 2,
                  borderRadius: 7,
                  borderWidth: 2,
                  borderColor: theme.color.text,
                  backgroundColor: step.done ? theme.color.text : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {step.done ? (
                  <Icon name="check" size={16} strokeWidth={3} color={theme.color.onPrimary} />
                ) : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  variant="bodyStrong"
                  style={{ textDecorationLine: step.done ? 'line-through' : 'none' }}
                >
                  {t(`steps.${step.key}.title`)}
                </Text>
                <Text variant="label" tone={step.due && !step.done ? 'danger' : 'secondary'}>
                  {when(step)}
                </Text>
                <Text variant="caption" tone="secondary">
                  {t(`steps.${step.key}.body`)}
                </Text>
              </View>
            </PressableScale>
          ))}
          {more > 0 && !all ? (
            <Button
              label={t('seeAll', { count: more })}
              variant="ghost"
              onPress={() => setAll(true)}
            />
          ) : null}
          {data.locked > 0 ? (
            <>
              <Text variant="caption" tone="secondary">
                {t('locked', { count: data.locked })}
              </Text>
              {owner ? (
                <Button
                  label={t('seePass')}
                  variant="secondary"
                  onPress={() => router.push('/(tabs)/profile')}
                />
              ) : null}
            </>
          ) : null}
          <Text variant="caption" tone="tertiary">
            {t('note')}
          </Text>
        </>
      )}
    </Card>
  );
}
