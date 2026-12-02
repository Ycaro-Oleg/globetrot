/**
 * This week on the trip (ADR-0026): the days left, the amount to put aside and the streak, with a one-tap
 * check-in. The same data as the web's Today screen (`GET /v1/trips/{id}/habit`).
 */
import { fromDecimal, formatMoney } from '@globetrot/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Button } from './button';
import { Card } from './states';
import { Text } from './text';

export function TodayCard({ tripId }: { tripId: string }) {
  const t = useTranslations('mobile.today');
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const habit = useQuery({
    queryKey: ['habit', tripId],
    queryFn: async () => {
      const { data } = await api.GET('/v1/trips/{id}/habit', { params: { path: { id: tripId } } });
      return data ?? null;
    },
  });
  if (!habit.data) return null;
  const { countdown, streak, suggested, checkedIn } = habit.data;
  const money = (m: { amount: string; currency: string }) =>
    formatMoney(fromDecimal(m.amount, m.currency as never), locale, { precision: 'whole' });

  const checkIn = async () => {
    setBusy(true);
    await api.POST('/v1/trips/{id}/checkin', {
      params: { path: { id: tripId } },
      body: { amount: suggested.amount },
    });
    setBusy(false);
    await queryClient.invalidateQueries({ queryKey: ['habit', tripId] });
  };

  return (
    <Card>
      <Text variant="label" tone="secondary">
        {t('title')}
      </Text>
      {countdown.daysLeft !== null ? (
        <Text variant="heading">{t('daysLeft', { count: countdown.daysLeft })}</Text>
      ) : null}
      <Text variant="body" tone="secondary">
        {t('streak', { count: streak })}
      </Text>
      {checkedIn ? (
        <Text variant="bodyStrong" tone="savings">
          ✓ {t('checkedIn', { amount: money(checkedIn) })}
        </Text>
      ) : Number(suggested.amount) > 0 ? (
        <>
          <Text variant="body">{t('suggested', { amount: money(suggested) })}</Text>
          <Button
            label={t('checkIn')}
            variant="secondary"
            busy={busy}
            onPress={() => void checkIn()}
          />
        </>
      ) : null}
    </Card>
  );
}
