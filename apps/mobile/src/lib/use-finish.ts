import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { useSnackbar } from '../components/snackbar';
import { enterApp, startAt } from './enter-app';
import { createFirstTrip, finishFunnel, type FirstTrip } from './funnel';
import { useLocale } from './i18n';
import { clearPendingSignUp } from './pending-signup';
import { useSession } from './session';

/** Says when the answers could not become a trip, with the way to solve it. */
function useSayFirstTrip() {
  const { api } = useSession();
  const { locale } = useLocale();
  const { show } = useSnackbar();
  const queryClient = useQueryClient();
  const t = useTranslations('mobile');
  return useCallback(
    (first: FirstTrip) => {
      const say = (trip: FirstTrip) => {
        if (trip === 'limit') {
          show({
            message: t('funnel.limit'),
            action: { label: t('funnel.seePlans'), onPress: () => router.push('/offer') },
          });
        } else if (trip === 'offline' || trip === 'failed') {
          show({
            message: t(trip === 'offline' ? 'funnel.offline' : 'funnel.failed'),
            action: {
              label: t('common.retry'),
              onPress: () =>
                void createFirstTrip(api, locale, t('common.estimate')).then((again) => {
                  if (again === 'created') {
                    show({ message: t('funnel.created') });
                    void queryClient.invalidateQueries();
                  } else say(again);
                }),
            },
          });
        }
      };
      say(first);
    },
    [api, locale, queryClient, show, t],
  );
}

/** After a session starts: first trip from the answers, then the offer, the notification prompt or the app. */
export function useFinishFunnel() {
  const { api, start } = useSession();
  const { locale } = useLocale();
  const t = useTranslations('mobile.common');
  const sayFirstTrip = useSayFirstTrip();
  return useCallback(
    async (token: string) => {
      await start(token);
      await clearPendingSignUp();
      const { trip, next } = await finishFunnel(api, locale, t('estimate'));
      if (next === '/(tabs)') await enterApp();
      else startAt(next);
      sayFirstTrip(trip);
    },
    [api, locale, sayFirstTrip, start, t],
  );
}

/** When the app opens signed in: answers kept from a sign-up without connection become the trip now, quietly. */
export function useKeptFirstTrip() {
  const { api } = useSession();
  const { locale } = useLocale();
  const queryClient = useQueryClient();
  const t = useTranslations('mobile.common');
  return useCallback(async () => {
    if ((await createFirstTrip(api, locale, t('estimate'))) === 'created')
      void queryClient.invalidateQueries();
  }, [api, locale, queryClient, t]);
}
