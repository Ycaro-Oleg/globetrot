import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useSnackbar } from '../components/snackbar';
import { problemCode } from './api';

/** Codes that mean "your plan does not include this": the offer answers better than an error line. */
const NEEDS_PLAN = new Set(['TRIP_LIMIT_REACHED', 'PLAN_REQUIRED']);

export type ActionResult<Data> =
  { ok: true; data: Data | undefined } | { ok: false; code?: string };

/**
 * Runs one API write behind a button. The button is always given back, whatever happens: no connection and refusals
 * are said in the snackbar, and a plan's limit opens the offer. `busy` holds the key of the action under way.
 */
export function useAction() {
  const t = useTranslations('mobile.common');
  const { show } = useSnackbar();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async <Data>(
      key: string,
      work: () => Promise<{ data?: Data; error?: unknown }>,
      options: { quiet?: boolean } = {},
    ): Promise<ActionResult<Data>> => {
      setBusy(key);
      try {
        const { data, error } = await work();
        if (error === undefined) return { ok: true, data };
        const code = problemCode(error);
        if (code && NEEDS_PLAN.has(code)) router.push('/offer');
        else if (!options.quiet) show({ message: t('error') });
        return code ? { ok: false, code } : { ok: false };
      } catch {
        // `fetch` throws only when nothing answered.
        if (!options.quiet) show({ message: t('offline') });
        return { ok: false };
      } finally {
        setBusy(null);
      }
    },
    [show, t],
  );
  return { busy, run };
}
