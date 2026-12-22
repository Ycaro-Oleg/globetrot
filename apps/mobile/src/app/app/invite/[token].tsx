/**
 * An invite link (ADR-0024): whose trip it is, what the role allows, and joining in one tap. The path is the web's,
 * so the same link opens here when the app is installed. The token is a secret: it is never logged or shown.
 */
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../../../components/button';
import { Icon } from '../../../components/icon';
import { FieldError, Screen } from '../../../components/screen';
import { useSnackbar } from '../../../components/snackbar';
import { Failed, Skeleton } from '../../../components/states';
import { Text } from '../../../components/text';
import { leaveLink, useOpenTrip } from '../../../lib/open-trip';
import { invitePath, isLinkId, savePendingLink } from '../../../lib/pending-link';
import { useSession } from '../../../lib/session';
import { useTheme } from '../../../lib/theme';
import { useAction } from '../../../lib/use-action';

export default function Invite() {
  const t = useTranslations('invitePage');
  const tm = useTranslations('mobile.invite');
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  const { status, api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const openTrip = useOpenTrip();
  const [problem, setProblem] = useState<'limit' | 'error' | null>(null);
  const signedIn = status === 'signedIn';
  const wellFormed = isLinkId(token);

  // Only someone with an account may read an invite, so it waits on the phone until they have one.
  useEffect(() => {
    if (status === 'signedOut') void savePendingLink(invitePath(token));
  }, [status, token]);

  const preview = useQuery({
    queryKey: ['invite', token],
    enabled: signedIn && wellFormed,
    queryFn: async () => {
      const { data, response } = await api.GET('/v1/invites/{token}', {
        params: { path: { token } },
      });
      if (data) return data;
      // A stopped or expired link is an answer, not a failure to retry.
      if (response.status === 404) return null;
      throw new Error('invite');
    },
  });
  const invite = wellFormed ? preview.data : null;

  const accept = async () => {
    setProblem(null);
    const result = await run(
      'accept',
      () => api.POST('/v1/invites/{token}', { params: { path: { token } } }),
      { quiet: true },
    );
    if (result.ok && result.data) {
      show({ message: tm('welcome', { trip: result.data.title }) });
      await openTrip(result.data.id);
    } else if (!result.ok && result.code === 'NOT_FOUND') {
      await preview.refetch();
    } else {
      setProblem(!result.ok && result.code === 'GUEST_LIMIT_REACHED' ? 'limit' : 'error');
    }
  };

  const footer = () => {
    if (invite === null)
      return <Button label={t('back')} variant="secondary" onPress={() => router.replace('/')} />;
    if (!signedIn)
      return (
        <>
          <Button label={tm('createAccount')} onPress={() => router.push('/sign-up')} />
          <Button label={tm('signIn')} variant="ghost" onPress={() => router.push('/sign-in')} />
        </>
      );
    if (!invite) return null;
    return invite.joined ? (
      <Button label={t('open')} onPress={() => void openTrip(invite.tripId)} />
    ) : (
      <Button label={t('accept')} busy={busy === 'accept'} onPress={() => void accept()} />
    );
  };

  const body = () => {
    if (invite === null)
      return (
        <Text variant="body" tone="secondary">
          {t('notFound')}
        </Text>
      );
    if (!signedIn)
      return (
        <Text variant="body" tone="secondary">
          {tm('signedOut')}
        </Text>
      );
    if (!invite)
      return preview.isPending ? (
        <Skeleton height={88} />
      ) : (
        <Failed onRetry={() => void preview.refetch()} />
      );
    return (
      <>
        <Text variant="body">{t('body', { owner: invite.ownerName, trip: invite.tripTitle })}</Text>
        <Text variant="body" tone="secondary">
          {invite.joined ? t('joined') : t(invite.role === 'editor' ? 'roleEditor' : 'roleViewer')}
        </Text>
        <FieldError message={problem ? t(problem) : null} />
      </>
    );
  };

  return (
    <Screen back onBack={leaveLink} footer={footer()}>
      <Mark />
      <Text variant="display">{t('title')}</Text>
      {body()}
    </Screen>
  );
}

function Mark() {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 64,
        height: 64,
        borderRadius: 32,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.primaryTint,
      }}
    >
      <Icon name="people" size={30} color={theme.color.text} />
    </View>
  );
}
