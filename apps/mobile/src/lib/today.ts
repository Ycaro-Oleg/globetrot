/** The person's own calendar day, read on the phone: the server does not know where they are. */
import { toLocalDate, tripCountdown, type LocalDate, type TripCountdown } from '@globetrot/domain';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function localToday(now: Date = new Date()): LocalDate {
  const pad = (n: number) => String(n).padStart(2, '0');
  return toLocalDate(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
}

/** Today, read again each time the app comes back to the front: it often stays open overnight on a trip. */
export function useToday(): LocalDate {
  const [today, setToday] = useState(localToday);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(localToday());
    });
    return () => listener.remove();
  }, []);
  return today;
}

/**
 * Where the trip stands today. The server's countdown when it agrees with the phone's day (it knows which tasks fit
 * the person's trip); the same domain rule on the phone when the saved copy is from another day.
 */
export function countdownToday(
  startDate: string | null,
  stops: readonly { readonly nights: number }[] | undefined,
  server: TripCountdown | undefined,
  today: LocalDate,
): TripCountdown | null {
  if (!startDate) return { daysLeft: null, phase: null, tasks: [] };
  if (!stops) return server ?? null;
  const nights = stops.reduce((sum, stop) => sum + stop.nights, 0);
  const local = tripCountdown(toLocalDate(startDate.slice(0, 10)), nights, today);
  return server && server.phase === local.phase ? { ...local, tasks: server.tasks } : local;
}
