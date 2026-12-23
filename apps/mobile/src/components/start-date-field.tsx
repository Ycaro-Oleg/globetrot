/**
 * The trip's first day, as one row: tapping it opens the system date picker (a dialog on Android, inline on iOS),
 * saved with `PATCH /v1/trips/{id}`. With it the days get real dates, the budget checks the savings against departure
 * and the plan until departure gets its dates. It can be removed again, with Undo.
 */
import { formatLocalDate } from '@globetrot/i18n';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { IconButton } from './icon-button';
import { Group, ListRow } from './list-row';
import { useSnackbar } from './snackbar';
import { Text } from './text';

/** A picked day as `YYYY-MM-DD`, read in the phone's own calendar (the picker gives local midnight). */
export const toCalendarDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const fromCalendarDate = (value: string) => {
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

export function StartDateField({
  tripId,
  startDate,
  readOnly,
}: {
  tripId: string;
  /** `YYYY-MM-DD` or an ISO timestamp from the API, or null. */
  startDate: string | null;
  /** Someone who can only see the trip. */
  readOnly?: boolean;
}) {
  const t = useTranslations('tripHub.date');
  const tt = useTranslations('todayPage');
  const td = useTranslations('departure');
  const tm = useTranslations('mobile.startDate');
  const tdays = useTranslations('daysPage');
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const [iosOpen, setIosOpen] = useState(false);
  const current = startDate ? startDate.slice(0, 10) : null;
  const words = current ? formatLocalDate(current, locale, { dateStyle: 'long' }) : null;

  const save = async (next: string | null) => {
    const result = await run('date', () =>
      api.PATCH('/v1/trips/{id}', {
        params: { path: { id: tripId } },
        body: { startDate: next },
      }),
    );
    // The date moves the days, the budget's answer, the countdown and the plan until departure.
    await queryClient.invalidateQueries();
    return result.ok;
  };

  const clear = async () => {
    const before = current;
    if (await save(null))
      show({
        message: tm('removed'),
        action: { label: tdays('undo'), onPress: () => void save(before) },
      });
  };

  const open = () => {
    const today = new Date();
    const value = current ? fromCalendarDate(current) : today;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        // A trip already under way keeps its own first day pickable.
        minimumDate: value < today ? value : today,
        onChange: (event, date) => {
          if (event.type === 'set' && date) void save(toCalendarDate(date));
        },
      });
    } else {
      setIosOpen((v) => !v);
    }
  };

  if (readOnly)
    return words ? (
      <Group>
        <ListRow icon="calendar" title={words} detail={t('label')} />
      </Group>
    ) : null;

  if (!words)
    return (
      <View style={{ gap: 8 }}>
        <Button
          label={tt('setDate')}
          icon="calendar"
          accessibilityHint={td('noDate')}
          variant="secondary"
          busy={busy === 'date'}
          onPress={open}
        />
        <Picker open={iosOpen} current={current} onPick={(day) => void save(day)} />
      </View>
    );

  return (
    <View style={{ gap: 8 }}>
      <Group>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 6 }}>
          <View style={{ flex: 1 }}>
            <ListRow icon="calendar" title={words} detail={tm('change')} onPress={open} />
          </View>
          <IconButton
            icon="close"
            variant="plain"
            label={tm('clear')}
            disabled={busy === 'date'}
            onPress={() => void clear()}
          />
        </View>
      </Group>
      <Picker
        open={iosOpen}
        current={current}
        onPick={(day) => {
          setIosOpen(false);
          void save(day);
        }}
      />
      {busy === 'date' ? (
        <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
          {t('saving')}
        </Text>
      ) : null}
    </View>
  );
}

/** iOS only: the calendar opens in the page, there is no dialog. */
function Picker({
  open,
  current,
  onPick,
}: {
  open: boolean;
  current: string | null;
  onPick: (day: string) => void;
}) {
  if (Platform.OS !== 'ios' || !open) return null;
  return (
    <DateTimePicker
      value={current ? fromCalendarDate(current) : new Date()}
      mode="date"
      display="inline"
      minimumDate={new Date()}
      onChange={(event, date) => {
        if (event.type === 'set' && date) onPick(toCalendarDate(date));
      }}
    />
  );
}
