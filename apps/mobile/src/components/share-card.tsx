/**
 * Share the trip (ADR-0028): a private public link (`/t/{slug}`) with the route, the month and whether you can go,
 * never your name or exact dates; optional amounts; stop sharing at any time. Sent through the phone's share sheet.
 * Same endpoints and strings (`tripHub.share`) as the web. Only the trip's owner gets this card.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, Share, Switch, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { webPage } from '../lib/env';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { useSnackbar } from './snackbar';
import { Card } from './states';
import { Text } from './text';

type Choice = 'showPlaces' | 'showAmounts';

export function ShareCard({ tripId, title }: { tripId: string; title: string }) {
  const t = useTranslations('tripHub.share');
  const th = useTranslations('mobile.home');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const [story, setStory] = useState(false);
  const key = ['share', tripId];
  const share = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/trips/{id}/share', {
        params: { path: { id: tripId } },
      });
      if (error || !data) throw new Error('share');
      return data;
    },
  });
  // Nothing to say until it is known whether there is a link: a "create" button over an existing one would mislead.
  if (!share.data) return null;
  const { slug, showAmounts, showPlaces } = share.data;
  const url = slug ? webPage(`/t/${slug}`) : null;

  const put = async (name: string, choice: Partial<Record<Choice, boolean>>) => {
    const { ok, ...result } = await run(name, () =>
      api.PUT('/v1/trips/{id}/share', {
        params: { path: { id: tripId } },
        body: { showAmounts, showPlaces, ...choice },
      }),
    );
    if (ok && 'data' in result && result.data) queryClient.setQueryData(key, result.data);
    else await queryClient.invalidateQueries({ queryKey: key });
  };
  const stop = () =>
    Alert.alert(th('stopTitle'), th('stopBody'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('stop'),
        style: 'destructive',
        onPress: () =>
          void run('stop', () =>
            api.DELETE('/v1/trips/{id}/share', { params: { path: { id: tripId } } }),
          ).then(() => queryClient.invalidateQueries({ queryKey: key })),
      },
    ]);

  /** The 1080×1920 progress card from the public link (ADR-0028), saved to the cache and handed to the share sheet. */
  const shareStory = async () => {
    if (!slug) return;
    setStory(true);
    try {
      const target = new File(Paths.cache, 'globetrot-story.png');
      if (target.exists) target.delete();
      const file = await File.downloadFileAsync(webPage(`/t/${slug}/story`), target);
      await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: t('story') });
    } catch {
      show({ message: t('error') });
    } finally {
      setStory(false);
    }
  };

  const toggle = (choice: Choice, value: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
      <Text variant="body" style={{ flex: 1 }} importantForAccessibility="no">
        {t(choice)}
      </Text>
      <Switch
        accessibilityLabel={t(choice)}
        value={value}
        disabled={busy === choice}
        onValueChange={(next) => void put(choice, { [choice]: next })}
        trackColor={{ true: theme.color.primary, false: theme.color.outline }}
        thumbColor={theme.color.card}
      />
    </View>
  );

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="heading" accessibilityRole="header">
          {t('title')}
        </Text>
        <Text variant="caption" tone="secondary">
          {t('hint')}
        </Text>
      </View>
      {url ? (
        <>
          <Text variant="label" selectable numberOfLines={2} accessibilityLabel={t('linkLabel')}>
            {url}
          </Text>
          <Button
            label={t('send')}
            icon="share"
            variant="secondary"
            onPress={() =>
              void Share.share({ message: `${t('postText', { title })} ${url}` }).catch(() =>
                show({ message: t('error') }),
              )
            }
          />
          <Button
            label={t('story')}
            icon="camera"
            variant="secondary"
            busy={story}
            onPress={() => void shareStory()}
          />
          {toggle('showPlaces', showPlaces)}
          {toggle('showAmounts', showAmounts)}
          <Button label={t('stop')} variant="ghost" busy={busy === 'stop'} onPress={stop} />
        </>
      ) : (
        <Button
          label={t('start')}
          icon="share"
          variant="secondary"
          busy={busy === 'start'}
          onPress={() => void put('start', {})}
        />
      )}
    </Card>
  );
}
