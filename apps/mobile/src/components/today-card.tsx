/**
 * What matters now on the trip (ADR-0026), by its phase. Before: this week's saving with a one-tap check-in of the
 * suggested amount, or the amount the person types, and what this phase asks for, each one tap away from the
 * checklist. Back home: what is left to do with the trip. While travelling the day itself comes first (`OnTheRoad`).
 * The same data and strings as the web's Today screen.
 */
import {
  CHECKLIST_LABEL_MAX_LENGTH,
  formatMoney,
  fromDecimal,
  toDecimalString,
  type ChecklistGroup,
  type TripCountdown,
} from '@globetrot/domain';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { typedAmount } from '../lib/amounts';
import { useLocale } from '../lib/i18n';
import { useHabit } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { Sheet } from './sheet';
import { useSnackbar } from './snackbar';
import { Card } from './states';
import { Text } from './text';
import { TextField } from './text-field';

type Money = { amount: string; currency: string };

/** This week's saving on the trip. Each person's own on a shared trip, so whoever only sees the plan has it too. */
export function SavingCard({ tripId }: { tripId: string }) {
  const t = useTranslations('todayPage');
  const th = useTranslations('mobile.home');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const habit = useHabit(tripId);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  if (!habit.data) {
    if (!habit.isError) return null;
    return (
      <Card>
        <Text variant="body" tone="secondary">
          {t('loadError')}
        </Text>
        <Button label={tc('retry')} variant="secondary" onPress={() => void habit.refetch()} />
      </Card>
    );
  }
  const { streak, suggested, checkedIn } = habit.data;
  const money = (m: Money) =>
    formatMoney(fromDecimal(m.amount, m.currency), locale, { precision: 'whole' });
  const offered = Number(suggested.amount) > 0;

  const checkIn = async (amount: string) => {
    setProblem(null);
    const result = await run(
      'checkin',
      () =>
        api.POST('/v1/trips/{id}/checkin', {
          params: { path: { id: tripId } },
          body: { amount },
        }),
      // The sheet covers the snackbar, so there the field itself says what went wrong.
      { quiet: typing },
    );
    if (!result.ok) {
      if (typing) setProblem(t('checkInError'));
      return;
    }
    setTyping(false);
    show({ message: t('checkedIn') });
    await Promise.all(
      ['habit', 'budget', 'savings-history', 'group-money', 'checklist'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, tripId] }),
      ),
    );
  };
  const openSheet = () => {
    // The field starts on the amount the button would have saved, written the way the person types it.
    const start = Number(checkedIn?.amount ?? suggested.amount);
    const text = (checkedIn?.amount ?? suggested.amount).replace(/\.00$/, '');
    setDraft(start > 0 ? (locale === 'pt-BR' ? text.replace('.', ',') : text) : '');
    setProblem(null);
    setTyping(true);
  };
  const saveTyped = () => {
    const amount = typedAmount(draft, suggested.currency);
    if (!amount) return setProblem(th('amountError'));
    void checkIn(toDecimalString(amount));
  };

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="heading" accessibilityRole="header">
          {t('weekTitle')}
        </Text>
        <Text variant="body" tone="secondary">
          {streak > 0 ? t('streak', { count: streak }) : t('streakStart')}
        </Text>
      </View>
      {checkedIn ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="check" size={20} strokeWidth={2.4} color={theme.color.savings} />
            <Text variant="bodyStrong" tone="savings" style={{ flex: 1 }}>
              {t('doneThisWeek', { amount: money(checkedIn) })}
            </Text>
          </View>
          <Button label={t('changeCheckIn')} variant="ghost" onPress={openSheet} />
        </>
      ) : (
        <>
          <Button
            label={offered ? th('saved', { amount: money(suggested) }) : t('checkIn')}
            busy={busy === 'checkin' && !typing}
            onPress={() => (offered ? void checkIn(suggested.amount) : openSheet())}
          />
          {offered ? (
            <Button label={th('otherAmount')} variant="ghost" onPress={openSheet} />
          ) : null}
        </>
      )}
      <Sheet
        open={typing}
        onClose={() => setTyping(false)}
        title={t('weekTitle')}
        footer={
          <Button
            label={checkedIn ? t('changeCheckIn') : t('checkIn')}
            busy={busy === 'checkin'}
            onPress={saveTyped}
          />
        }
      >
        <TextField
          label={`${t('amountLabel')} (${suggested.currency})`}
          value={draft}
          onChangeText={(text) => {
            setDraft(text);
            setProblem(null);
          }}
          keyboardType="decimal-pad"
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={saveTyped}
          hint={t('checkInHint')}
          error={problem}
        />
      </Sheet>
    </Card>
  );
}

/** Which checklist a phase's suggestion goes to; the others are reminders only (as on the web). */
const TASK_GROUP: Readonly<Record<string, ChecklistGroup>> = {
  passport: 'documents',
  entryRules: 'documents',
  insurance: 'documents',
  vaccines: 'documents',
  documents: 'documents',
  flights: 'bookings',
  stays: 'bookings',
  transfers: 'bookings',
  esim: 'packing',
  packing: 'packing',
  offline: 'packing',
  cards: 'money',
};
/** The reminders with a screen of their own. */
const TASK_SCREEN: Readonly<Record<string, '/budget' | '/board'>> = {
  dailyCosts: '/budget',
  settle: '/budget',
  photos: '/board',
  memories: '/board',
};
const isTask = (task: string) => task in TASK_GROUP || task in TASK_SCREEN;

/** What this phase of the trip asks for: a tap adds it to the checklist or opens where it is done. */
export function PhaseCard({
  tripId,
  countdown,
  canEdit,
}: {
  tripId: string;
  countdown: TripCountdown;
  canEdit: boolean;
}) {
  const t = useTranslations('todayPage');
  const th = useTranslations('mobile.home');
  const theme = useTheme();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const [added, setAdded] = useState<readonly string[]>([]);
  const { phase } = countdown;
  // A task from a newer server would show as its key.
  const tasks = countdown.tasks.filter(isTask);
  if (!phase || tasks.length === 0) return null;
  const label = (task: string) => t(`tasks.${task}` as 'tasks.passport');

  const add = async (task: string) => {
    const group = TASK_GROUP[task];
    if (!group) return;
    const result = await run(task, () =>
      api.POST('/v1/trips/{id}/checklist', {
        params: { path: { id: tripId } },
        body: { items: [{ group, label: label(task).slice(0, CHECKLIST_LABEL_MAX_LENGTH) }] },
      }),
    );
    if (!result.ok) return;
    setAdded((current) => [...current, task]);
    show({ message: t('taskAdded', { task: label(task) }) });
    await queryClient.invalidateQueries({ queryKey: ['checklist', tripId] });
  };

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="heading" accessibilityRole="header">
          {phase === 'back' ? t('back') : th('nextUp')}
        </Text>
        <Text variant="caption" tone="secondary">
          {phase === 'back' ? th('backBody') : t(`phase.${phase}`)}
        </Text>
      </View>
      {tasks.map((task) => {
        const screen = TASK_SCREEN[task];
        return (
          <View
            key={task}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
          >
            <Text variant="body" style={{ flex: 1 }}>
              {label(task)}
            </Text>
            {!canEdit ? null : added.includes(task) ? (
              <View
                accessible
                accessibilityLabel={`${t('added')}: ${label(task)}`}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="check" strokeWidth={2.4} color={theme.color.savings} />
              </View>
            ) : screen ? (
              <IconButton
                icon="next"
                variant="plain"
                label={label(task)}
                onPress={() => router.push(screen)}
              />
            ) : (
              <IconButton
                icon="add"
                label={`${t('addToChecklist')}: ${label(task)}`}
                disabled={busy === task}
                onPress={() => void add(task)}
              />
            )}
          </View>
        );
      })}
    </Card>
  );
}
