import { router } from 'expo-router';
import { useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { finishFunnel } from './funnel';
import { useLocale } from './i18n';
import { useSession } from './session';

/** After a session starts: first trip from the answers, then the notification prompt or the app. */
export function useFinishFunnel() {
  const { api, start } = useSession();
  const { locale } = useLocale();
  const t = useTranslations('mobile.common');
  return useCallback(
    async (token: string) => {
      await start(token);
      const next = await finishFunnel(api, locale, t('estimate')).catch(() => '/(tabs)' as const);
      router.replace(next);
    },
    [api, locale, start, t],
  );
}
