/**
 * The trip's savings (`PUT /v1/trips/{id}/savings`). The monthly amount shows at once and is written a moment after the
 * last tap, alone: the amount already saved is never sent back with it, because a check-in may have raised it since.
 */
import type { Money } from '@globetrot/domain';
import { toDecimalString } from '@globetrot/domain';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useSnackbar } from '../components/snackbar';
import { useSession } from './session';
import { useAction } from './use-action';

const WAIT = 600;

export function useSavings(tripId: string | null) {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { run } = useAction();
  const { show } = useSnackbar();
  const t = useTranslations('budgetPage');
  const tc = useTranslations('mobile.common');
  /** What the person chose and the server has not answered yet. */
  const [chosen, setChosen] = useState<Money | null>(null);
  const waiting = useRef<{ tripId: string; amount: Money; timer: ReturnType<typeof setTimeout> }>(
    undefined,
  );
  const latest = useRef(0);
  // One write after another, so an older amount never lands on a newer one.
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const put = async (id: string, body: { saved: string } | { monthly: string }) => {
    const result = await run(
      'savings',
      () => api.PUT('/v1/trips/{id}/savings', { params: { path: { id } }, body }),
      { quiet: true },
    );
    if (result.ok) {
      if (result.data) queryClient.setQueryData(['budget', id], result.data);
      for (const key of ['habit', 'savings-history', 'checklist'])
        void queryClient.invalidateQueries({ queryKey: [key, id] });
    }
    return result;
  };

  const send = () => {
    const next = waiting.current;
    if (!next) return;
    clearTimeout(next.timer);
    waiting.current = undefined;
    const turn = ++latest.current;
    line.current = line.current.then(async () => {
      const result = await put(next.tripId, { monthly: toDecimalString(next.amount) });
      // Someone still tapping keeps their own number; otherwise the server's is shown again.
      if (turn === latest.current && !waiting.current) setChosen(null);
      if (!result.ok) show({ message: result.code ? t('savingsError') : tc('offline') });
    });
  };
  const chooseMonthly = (amount: Money) => {
    if (!tripId) return;
    setChosen(amount);
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { tripId, amount, timer: setTimeout(send, WAIT) };
  };

  // Leaving the screen within the wait still saves.
  const leave = useRef(send);
  useEffect(() => {
    leave.current = send;
  });
  useEffect(() => () => leave.current(), []);

  /** Sets what is already saved, typed by the person. */
  const saveSaved = (amount: Money) => put(tripId ?? '', { saved: toDecimalString(amount) });

  return { chosen, chooseMonthly, saveSaved };
}
