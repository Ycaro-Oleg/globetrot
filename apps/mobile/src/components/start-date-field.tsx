/**
 * The trip's first day: the system date picker (a dialog on Android, inline on iOS), saved with
 * `PATCH /v1/trips/{id}`. With it the days get real dates, the budget checks the savings against departure and the
 * plan until departure gets its dates. It can be removed again.
 */
import { formatLocalDate } from '@globetrot/i18n';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Button } from './button';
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
}: {
  tripId: string;
  /** `YYYY-MM-DD` or an ISO timestamp from the API, or null. */
  startDate: string | null;
}) {
  const t = useTranslations('tripHub.date');
  const tt = useTranslations('todayPage');
  const td = useTranslations('departure');
  const tm = useTranslations('mobile.startDate');
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [iosOpen, setIosOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = startDate ? startDate.slice(0, 10) : null;

  const save = async (next: string | null) => {
    setFailed(false);
    const { error } = await api.PATCH('/v1/trips/{id}', {
      params: { path: { id: tripId } },
      body: { startDate: next },
    });
    if (error) setFailed(true);
    // The date moves the days, the budget's answer, the countdown and the plan until departure.
    await queryClient.invalidateQueries();
  };

  const open = () => {
    const value = current ? fromCalendarDate(current) : new Date();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        minimumDate: new Date(),
        onChange: (event, date) => {
          if (event.type === 'set' && date) void save(toCalendarDate(date));
        },
      });
    } else {
      setIosOpen((v) => !v);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <Text variant="label" tone="secondary">
        {t('label')}
      </Text>
      {current ? (
        <Text variant="bodyStrong">{formatLocalDate(current, locale, { dateStyle: 'long' })}</Text>
      ) : null}
      <Button
        label={current ? tm('change') : tt('setDate')}
        accessibilityHint={current ? undefined : td('noDate')}
        variant="secondary"
        onPress={open}
      />
      {Platform.OS === 'ios' && iosOpen ? (
        <DateTimePicker
          value={current ? fromCalendarDate(current) : new Date()}
          mode="date"
          display="inline"
          minimumDate={new Date()}
          onChange={(event, date) => {
            if (event.type === 'set' && date) {
              setIosOpen(false);
              void save(toCalendarDate(date));
            }
          }}
        />
      ) : null}
      {current ? (
        <Button label={tm('clear')} variant="ghost" onPress={() => void save(null)} />
      ) : null}
      {failed ? (
        <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
          {t('error')}
        </Text>
      ) : null}
    </View>
  );
}
