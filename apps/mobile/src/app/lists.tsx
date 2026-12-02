/**
 * Lists, stamps and the passport (#239): the four checklists (add, tick, remove, a suggested starter list), the nine
 * readiness stamps as they stand, and the commemorative visas. Same endpoints as the web's Lists and Passport.
 * The passport is decorative, never an official document.
 */
import { catalogs } from '@globetrot/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { PressableScale } from '../components/pressable-scale';
import { Screen } from '../components/screen';
import { Card, Failed, Loading } from '../components/states';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { flagEmoji } from '../lib/flags';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';

const GROUPS = ['documents', 'money', 'bookings', 'packing'] as const;
const STAMPS = [
  'dest',
  'route',
  'budget',
  'saved',
  'docs',
  'stays',
  'itin',
  'check',
  'ready',
] as const;
type Group = (typeof GROUPS)[number];

export default function Lists() {
  const t = useTranslations('mobile.lists');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { locale } = useLocale();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const { trip, loading } = useCurrentTrip();
  const tripId = trip?.id ?? null;
  const [drafts, setDrafts] = useState<Record<Group, string>>({
    documents: '',
    money: '',
    bookings: '',
    packing: '',
  });
  const [celebrate, setCelebrate] = useState<string[]>([]);

  const lists = useQuery({
    queryKey: ['checklist', tripId],
    enabled: !!tripId,
    queryFn: async () => {
      const { data } = await api.GET('/v1/trips/{id}/checklist', {
        params: { path: { id: tripId! } },
      });
      if (!data) throw new Error('checklist');
      return data;
    },
  });
  const visas = useQuery({
    queryKey: ['visas'],
    queryFn: async () => (await api.GET('/v1/visas')).data?.visas ?? [],
  });

  if (loading || lists.isLoading) return <Loading />;
  if (lists.error || !lists.data || !tripId) return <Failed onRetry={() => void lists.refetch()} />;
  const { items, readiness } = lists.data;
  // Hermes may lack Intl.DisplayNames: the country code stands in.
  const countryName = (code: string) => {
    try {
      return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
    } catch {
      return code;
    }
  };

  const after = async (response: { data?: unknown }) => {
    const earned = (response.data as { stampsEarned?: string[] } | undefined)?.stampsEarned ?? [];
    if (earned.length > 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCelebrate(earned);
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['checklist', tripId] }),
      queryClient.invalidateQueries({ queryKey: ['habit', tripId] }),
    ]);
  };

  const addItems = async (list: { group: Group; label: string }[]) => {
    if (list.length === 0) return;
    await after(
      await api.POST('/v1/trips/{id}/checklist', {
        params: { path: { id: tripId } },
        body: { items: list },
      }),
    );
  };

  const starter = () => {
    const suggestions = catalogs[locale].listsPage.suggestions as unknown as Record<
      Group,
      Record<string, string>
    >;
    return GROUPS.flatMap((group) =>
      Object.values(suggestions[group] ?? {}).map((label) => ({ group, label })),
    );
  };

  return (
    <Screen>
      <Text variant="display">{t('title')}</Text>

      {celebrate.length > 0 ? (
        <Animated.View entering={reduced ? undefined : ZoomIn.duration(260)}>
          <Card>
            <Text variant="heading" accessibilityLiveRegion="polite">
              {t('newStamp', {
                name: celebrate
                  .map((s) => t(`stampNames.${s as (typeof STAMPS)[number]}`))
                  .join(', '),
              })}
            </Text>
            <Button label={tc('close')} variant="ghost" onPress={() => setCelebrate([])} />
          </Card>
        </Animated.View>
      ) : null}

      {items.length === 0 ? (
        <Button label={t('starter')} variant="secondary" onPress={() => void addItems(starter())} />
      ) : null}

      {GROUPS.map((group) => (
        <Card key={group}>
          <Text variant="heading">{t(`groups.${group}`)}</Text>
          {items
            .filter((item) => item.group === group)
            .map((item) => (
              <View
                key={item.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}
              >
                <PressableScale
                  haptic="selection"
                  accessibilityRole="checkbox"
                  accessibilityLabel={item.label}
                  accessibilityState={{ checked: item.done }}
                  onPress={() =>
                    void api
                      .PATCH('/v1/trips/{id}/checklist/{itemId}', {
                        params: { path: { id: tripId, itemId: item.id } },
                        body: { done: !item.done },
                      })
                      .then(after)
                  }
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 48,
                  }}
                >
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 8,
                      borderWidth: 2,
                      borderColor: theme.color.text,
                      backgroundColor: item.done ? theme.color.text : 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {item.done ? (
                      <Text variant="caption" tone="onPrimary">
                        ✓
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    variant="body"
                    style={{ flex: 1, textDecorationLine: item.done ? 'line-through' : 'none' }}
                  >
                    {item.label}
                  </Text>
                </PressableScale>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={t('remove', { name: item.label })}
                  onPress={() =>
                    void api
                      .DELETE('/v1/trips/{id}/checklist/{itemId}', {
                        params: { path: { id: tripId, itemId: item.id } },
                      })
                      .then(after)
                  }
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text variant="bodyStrong">✕</Text>
                </PressableScale>
              </View>
            ))}
          <TextField
            label={t('newItem')}
            value={drafts[group]}
            maxLength={120}
            onChangeText={(value) => setDrafts((d) => ({ ...d, [group]: value }))}
            onSubmitEditing={() => {
              const label = drafts[group].trim();
              if (!label) return;
              setDrafts((d) => ({ ...d, [group]: '' }));
              void addItems([{ group, label }]);
            }}
            returnKeyType="done"
          />
        </Card>
      ))}

      <Card>
        <Text variant="heading">{t('stamps')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {STAMPS.map((stamp) => {
            const earned = readiness[stamp];
            return (
              <View
                key={stamp}
                accessible
                accessibilityLabel={`${t(`stampNames.${stamp}`)}: ${earned ? t('earned') : t('notYet')}`}
                style={{
                  width: '30%',
                  aspectRatio: 1,
                  borderRadius: 999,
                  borderWidth: 2.5,
                  borderStyle: earned ? 'solid' : 'dashed',
                  borderColor: earned ? theme.color.cta : theme.color.outline,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 6,
                }}
              >
                <Text
                  variant="caption"
                  tone={earned ? 'cta' : 'tertiary'}
                  style={{ textAlign: 'center' }}
                >
                  {earned ? '✓ ' : ''}
                  {t(`stampNames.${stamp}`)}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>

      <Card>
        <Text variant="heading">{t('passport')}</Text>
        <Text variant="caption" tone="secondary">
          {t('passportBody')}
        </Text>
        {(visas.data ?? []).length === 0 ? (
          <Text variant="body" tone="secondary">
            {t('noVisas')}
          </Text>
        ) : null}
        {(visas.data ?? []).map((visa) => (
          <View
            key={visa.countryCode}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
          >
            <Text
              style={{ fontSize: 26 }}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              {flagEmoji(visa.countryCode)}
            </Text>
            <Text variant="bodyStrong">
              {t('visaOn', { country: countryName(visa.countryCode), city: visa.city })}
            </Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
