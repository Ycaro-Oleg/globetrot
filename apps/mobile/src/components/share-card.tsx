/**
 * Share the trip (ADR-0028): a private public link (`/t/{slug}`) with the route, the month and whether you can go,
 * never your name or exact dates; optional amounts; stop sharing at any time. Sent through the phone's share sheet.
 * Same endpoints and strings (`tripHub.share`) as the web.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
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
  const [story, setStory] = useState(false);
  const share = useQuery({
    queryKey: ['share', tripId],
    queryFn: async () =>
      (await api.GET('/v1/trips/{id}/share', { params: { path: { id: tripId } } })).data ?? null,
  });

  const put = async (choice: { showAmounts?: boolean; showPlaces?: boolean }) => {
    setError(false);
    const { error: failure } = await api.PUT('/v1/trips/{id}/share', {
      params: { path: { id: tripId } },
      body: {
        showAmounts: share.data?.showAmounts ?? false,
        showPlaces: share.data?.showPlaces ?? false,
        ...choice,
      },
    });
    if (failure) setError(true);
    await queryClient.invalidateQueries({ queryKey: ['share', tripId] });
  };
  const stop = async () => {
    await api.DELETE('/v1/trips/{id}/share', { params: { path: { id: tripId } } });
    await queryClient.invalidateQueries({ queryKey: ['share', tripId] });
  };

  const slug = share.data?.slug ?? null;

  /** The 1080×1920 progress card from the public link (ADR-0028), saved to the cache and handed to the share sheet. */
  const shareStory = async () => {
    if (!slug) return;
    setStory(true);
    setError(false);
    try {
      const target = new File(Paths.cache, 'globetrot-story.png');
      if (target.exists) target.delete();
      const file = await File.downloadFileAsync(webPage(`/t/${slug}/story`), target);
      await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: t('story') });
    } catch {
      setError(true);
    } finally {
      setStory(false);
    }
  };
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
          <Button
            label={t('story')}
            variant="secondary"
            busy={story}
            disabled={story}
            onPress={() => void shareStory()}
          />
          <Button
            label={t('showPlaces')}
            variant={share.data?.showPlaces ? 'primary' : 'secondary'}
            onPress={() => void put({ showPlaces: !share.data?.showPlaces })}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button
                label={t('showAmounts')}
                variant={share.data?.showAmounts ? 'primary' : 'secondary'}
                onPress={() => void put({ showAmounts: !share.data?.showAmounts })}
              />
            </View>
          </View>
          <Button label={t('stop')} variant="ghost" onPress={() => void stop()} />
        </>
      ) : (
        <Button label={t('start')} variant="secondary" onPress={() => void put({})} />
      )}
      {error ? (
        <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
          {t('error')}
        </Text>
      ) : null}
    </Card>
  );
}
