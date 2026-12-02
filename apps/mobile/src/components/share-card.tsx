/**
 * Share the trip (ADR-0028): a private public link (`/t/{slug}`) with the route, the month and whether you can go,
 * never your name or exact dates; optional amounts; stop sharing at any time. Sent through the phone's share sheet.
 * Same endpoints and strings (`tripHub.share`) as the web.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { webPage } from '../lib/env';
import { useSession } from '../lib/session';
import { Button } from './button';
import { Card } from './states';
import { Text } from './text';

export function ShareCard({ tripId, title }: { tripId: string; title: string }) {
  const t = useTranslations('tripHub.share');
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [error, setError] = useState(false);
  const share = useQuery({
    queryKey: ['share', tripId],
    queryFn: async () =>
      (await api.GET('/v1/trips/{id}/share', { params: { path: { id: tripId } } })).data ?? null,
  });

  const put = async (showAmounts: boolean) => {
    setError(false);
    const { error: failure } = await api.PUT('/v1/trips/{id}/share', {
      params: { path: { id: tripId } },
      body: { showAmounts },
    });
    if (failure) setError(true);
    await queryClient.invalidateQueries({ queryKey: ['share', tripId] });
  };
  const stop = async () => {
    await api.DELETE('/v1/trips/{id}/share', { params: { path: { id: tripId } } });
    await queryClient.invalidateQueries({ queryKey: ['share', tripId] });
  };

  const slug = share.data?.slug ?? null;
  const url = slug ? webPage(`/t/${slug}`) : null;

  return (
    <Card>
      <Text variant="label" tone="secondary">
        {t('title')}
      </Text>
      <Text variant="caption" tone="secondary">
        {t('hint')}
      </Text>
      {url ? (
        <>
          <Text variant="bodyStrong" selectable accessibilityLabel={t('linkLabel')}>
            {url}
          </Text>
          <Button
            label={t('send')}
            onPress={() => void Share.share({ message: `${t('postText', { title })} ${url}`, url })}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                label={t('showAmounts')}
                variant={share.data?.showAmounts ? 'primary' : 'secondary'}
                onPress={() => void put(!share.data?.showAmounts)}
              />
            </View>
          </View>
          <Button label={t('stop')} variant="ghost" onPress={() => void stop()} />
        </>
      ) : (
        <Button label={t('start')} variant="secondary" onPress={() => void put(false)} />
      )}
      {error ? (
        <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
          {t('error')}
        </Text>
      ) : null}
    </Card>
  );
}
