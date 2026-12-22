/**
 * Who plans the trip (ADR-0024): everyone's role, an invite sent through the phone's own share sheet (Globetrot sends
 * nothing), the invites still open, and leaving. Same endpoints and strings (`tripMembers`) as the web's card; how
 * many people may join is the server's answer.
 */
import { formatLocalDate } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { IconButton } from '../components/icon-button';
import { Group, ListRow } from '../components/list-row';
import { Screen } from '../components/screen';
import { Segmented } from '../components/segmented';
import { useSnackbar } from '../components/snackbar';
import { Card, Failed, OfflineNote, Skeleton } from '../components/states';
import { Text } from '../components/text';
import { webPage } from '../lib/env';
import { useLocale } from '../lib/i18n';
import { useOpenTrip } from '../lib/open-trip';
import { invitePath } from '../lib/pending-link';
import { useCurrentTrip } from '../lib/queries';
import { useSession } from '../lib/session';
import { useAction } from '../lib/use-action';

type InviteRole = 'editor' | 'viewer';

/** The day on this phone, as a calendar date: an invite made at night must not show tomorrow's. */
function localDay(iso: string): string {
  const at = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

export default function People() {
  const t = useTranslations('tripMembers');
  const tm = useTranslations('mobile.people');
  const { trip, loading, error, refetch } = useCurrentTrip();
  return (
    <Screen title={t('title')} onRefresh={() => refetch()}>
      {trip ? (
        <TripPeople key={trip.id} tripId={trip.id} tripTitle={trip.title} />
      ) : loading ? (
        <Waiting />
      ) : error ? (
        <Failed onRetry={() => void refetch()} />
      ) : (
        <Text variant="body" tone="secondary">
          {tm('noTrip')}
        </Text>
      )}
    </Screen>
  );
}

function Waiting() {
  return (
    <>
      <Skeleton height={136} />
      <Skeleton height={220} />
    </>
  );
}

function TripPeople({ tripId, tripTitle }: { tripId: string; tripTitle: string }) {
  const t = useTranslations('tripMembers');
  const tm = useTranslations('mobile.people');
  const tc = useTranslations('mobile.common');
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const queryClient = useQueryClient();
  const openTrip = useOpenTrip();
  const [role, setRole] = useState<InviteRole>('editor');
  // A link is shown once by the server, so the one just made is kept here: the share sheet may be closed by mistake,
  // and sending to a second person needs no second link.
  const [made, setMade] = useState<Partial<Record<InviteRole, string>>>({});

  const people = useQuery({
    queryKey: ['members', tripId],
    queryFn: async () => {
      const { data } = await api.GET('/v1/trips/{id}/members', {
        params: { path: { id: tripId } },
      });
      if (!data) throw new Error('members');
      return data;
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['members', tripId] });
  const data = people.data;
  if (!data) {
    return people.isPending ? <Waiting /> : <Failed onRetry={() => void people.refetch()} />;
  }
  const owner = data.members.find((member) => member.role === 'owner');
  const isOwner = owner?.you === true;
  const full = data.guestLimit !== null && data.members.length - 1 >= data.guestLimit;

  const send = async () => {
    let url = made[role];
    if (!url) {
      const result = await run('invite', () =>
        api.POST('/v1/trips/{id}/invites', { params: { path: { id: tripId } }, body: { role } }),
      );
      if (!result.ok) {
        if (result.code === 'GUEST_LIMIT_REACHED') {
          show({
            message: t('limit'),
            action: { label: tm('seePlans'), onPress: () => router.push('/offer') },
          });
          void refresh();
        }
        return;
      }
      if (!result.data) return;
      url = webPage(invitePath(result.data.token));
      setMade((current) => ({ ...current, [role]: url }));
      void refresh();
    }
    // Closing the share sheet is not an error, and the link stays ready.
    await Share.share({ message: `${tm('message', { trip: tripTitle })} ${url}` }).catch(
      () => undefined,
    );
  };

  const stop = (invite: { id: string; role: InviteRole }) =>
    ask({
      title: tm('cancelTitle'),
      body: tm('cancelBody'),
      yes: tm('cancelYes'),
      no: tm('keep'),
      onYes: async () => {
        const result = await run(invite.id, () =>
          api.DELETE('/v1/trips/{id}/invites/{inviteId}', {
            params: { path: { id: tripId, inviteId: invite.id } },
          }),
        );
        if (result.ok) {
          // It may be the one kept above: the next send makes a new link.
          setMade((current) => ({ ...current, [invite.role]: undefined }));
          show({ message: t('revoked') });
        }
        await refresh();
      },
    });

  const remove = (member: { userId: string; name: string }) =>
    ask({
      title: tm('removeTitle', { name: member.name }),
      body: tm('removeBody'),
      yes: t('remove'),
      no: tc('cancel'),
      onYes: async () => {
        const result = await run(member.userId, () =>
          api.DELETE('/v1/trips/{id}/members/{userId}', {
            params: { path: { id: tripId, userId: member.userId } },
          }),
        );
        if (result.ok) show({ message: t('removed', { name: member.name }) });
        await refresh();
      },
    });

  const leave = () =>
    ask({
      title: tm('leaveTitle', { trip: tripTitle }),
      body: tm('leaveBody', { owner: owner?.name ?? '' }),
      yes: tm('leaveYes'),
      no: tc('cancel'),
      onYes: async () => {
        const result = await run('leave', () =>
          api.POST('/v1/trips/{id}/leave', { params: { path: { id: tripId } } }),
        );
        if (!result.ok) return;
        show({ message: tm('left', { trip: tripTitle }) });
        await openTrip(null);
      },
    });

  return (
    <>
      {people.error ? <OfflineNote onRetry={() => void people.refetch()} /> : null}
      <Text variant="body" tone="secondary">
        {tm('intro')}
      </Text>
      <Group>
        {data.members.map((member) => (
          <ListRow
            key={member.userId}
            icon="profile"
            title={member.you ? t('you', { name: member.name }) : member.name}
            detail={t(`role.${member.role}`)}
            trailing={
              isOwner && member.role !== 'owner' ? (
                <IconButton
                  icon="remove"
                  variant="plain"
                  label={tm('removePerson', { name: member.name })}
                  disabled={busy !== null}
                  onPress={() => remove(member)}
                />
              ) : undefined
            }
          />
        ))}
      </Group>

      {isOwner ? (
        <>
          <Card>
            <Text variant="heading" accessibilityRole="header">
              {tm('inviteTitle')}
            </Text>
            {full ? (
              <>
                <Text variant="body" tone="secondary">
                  {t('limit')}
                </Text>
                <Button label={tm('seePlans')} onPress={() => router.push('/offer')} />
              </>
            ) : (
              <>
                <Text variant="body" tone="secondary">
                  {data.guestLimit === null
                    ? t('hint')
                    : t('hintLimit', { count: data.guestLimit })}
                </Text>
                <View style={{ gap: 8, marginTop: 4, marginBottom: 4 }}>
                  <Text variant="label">{t('roleLabel')}</Text>
                  <Segmented
                    label={t('roleLabel')}
                    options={[
                      { value: 'editor', label: t('roleChoice.editor') },
                      { value: 'viewer', label: t('roleChoice.viewer') },
                    ]}
                    value={role}
                    onChange={setRole}
                  />
                </View>
                <Button
                  label={made[role] ? tm('sendAgain') : tm('send')}
                  icon="share"
                  busy={busy === 'invite'}
                  disabled={busy !== null && busy !== 'invite'}
                  onPress={() => void send()}
                />
              </>
            )}
          </Card>
          {data.invites.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text variant="label" tone="secondary" accessibilityRole="header">
                {tm('pending')}
              </Text>
              <Group>
                {data.invites.map((invite) => {
                  const until = formatLocalDate(localDay(invite.expiresAt), locale, {
                    day: 'numeric',
                    month: 'long',
                  });
                  return (
                    <ListRow
                      key={invite.id}
                      icon="time"
                      title={t('linkLabel')}
                      detail={tm('worksUntil', { role: t(`role.${invite.role}`), date: until })}
                      trailing={
                        <IconButton
                          icon="close"
                          variant="plain"
                          label={tm('cancelInvite', { role: t(`role.${invite.role}`) })}
                          disabled={busy !== null}
                          onPress={() => stop(invite)}
                        />
                      }
                    />
                  );
                })}
              </Group>
            </View>
          ) : null}
        </>
      ) : (
        <Button label={t('leave')} variant="ghost" busy={busy === 'leave'} onPress={leave} />
      )}
    </>
  );
}

/** The system's own dialog: these take someone's access away, and undoing would need a new invite. */
function ask({
  title,
  body,
  yes,
  no,
  onYes,
}: {
  title: string;
  body: string;
  yes: string;
  no: string;
  onYes: () => Promise<void>;
}) {
  Alert.alert(
    title,
    body,
    [
      { text: no, style: 'cancel' },
      { text: yes, style: 'destructive', onPress: () => void onYes() },
    ],
    { cancelable: true },
  );
}
