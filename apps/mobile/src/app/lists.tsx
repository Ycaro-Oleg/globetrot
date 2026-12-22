/**
 * Lists, stamps and the passport (#239). Two views: the four checklists (tick, add with the keyboard staying open,
 * remove with Undo, suggested items) and the passport, with this trip's nine readiness stamps and the commemorative
 * visas. The passport is decorative, never an official document.
 */
import {
  CHECKLIST_GROUPS,
  CHECKLIST_LABEL_MAX_LENGTH,
  type ChecklistGroup,
} from '@globetrot/domain';
import { catalogs, formatLocalDate } from '@globetrot/i18n';
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { Button } from '../components/button';
import { Icon, type IconName } from '../components/icon';
import { IconButton } from '../components/icon-button';
import { Group, ListRow } from '../components/list-row';
import { PressableScale } from '../components/pressable-scale';
import { Screen } from '../components/screen';
import { Segmented } from '../components/segmented';
import { useSnackbar } from '../components/snackbar';
import { Card, Failed, OfflineNote, Skeleton } from '../components/states';
import { Text } from '../components/text';
import { TextField } from '../components/text-field';
import { countryName } from '../lib/country-names';
import { flagEmoji } from '../lib/flags';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip } from '../lib/queries';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { isWaiting, useChecklist, type Checklist, type ChecklistItem } from '../lib/use-checklist';

/** The nine readiness stamps in the order a trip earns them, each with the thing it is about. */
const STAMPS = [
  ['dest', 'pin'],
  ['route', 'route'],
  ['budget', 'budget'],
  ['saved', 'star'],
  ['docs', 'note'],
  ['stays', 'stay'],
  ['itin', 'days'],
  ['check', 'lists'],
  ['ready', 'flag'],
] as const satisfies readonly (readonly [string, IconName])[];

export default function Lists() {
  const t = useTranslations('mobile.lists');
  const tl = useTranslations('listsPage');
  const { locale } = useLocale();
  const { show } = useSnackbar();
  const { trip, loading, error: tripError, refetch } = useCurrentTrip();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'lists' | 'passport'>(
    params.tab === 'passport' ? 'passport' : 'lists',
  );
  const { lists, busy, tick, add, remove, putBack } = useChecklist(trip?.id ?? null, (earned) => {
    const names = STAMPS.filter(([key]) => earned.includes(key)).map(([key]) =>
      t(`stampNames.${key}`),
    );
    if (names.length === 0) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    show({
      message: t('newStamp', { name: names.join(', ') }),
      action: { label: tl('seePassport'), onPress: () => setTab('passport') },
    });
  });

  if (!trip && !loading)
    return (
      <Screen title={t('title')}>
        {tripError ? (
          <Failed onRetry={() => void refetch()} />
        ) : (
          <>
            <Text variant="body" tone="secondary">
              {tl('noTrip')}
            </Text>
            <Button label={tl('goTrips')} onPress={() => router.push('/trips')} />
          </>
        )}
      </Screen>
    );
  if (!trip || !lists.data)
    return (
      <Screen title={t('title')}>
        {trip && lists.error ? (
          <Failed onRetry={() => void lists.refetch()} />
        ) : (
          <>
            <Skeleton height={52} />
            <Skeleton height={180} />
            <Skeleton height={180} />
          </>
        )}
      </Screen>
    );

  const canEdit = trip.role !== 'viewer';
  const { items } = lists.data;
  /** The usual items of each list, in the language on the screen. */
  const suggestions = (group: ChecklistGroup) =>
    Object.values(catalogs[locale].listsPage.suggestions[group]).filter(
      (label) => !items.some((item) => item.group === group && item.label === label),
    );
  const removeItem = async (item: ChecklistItem) => {
    const result = await remove(item);
    if (result.ok)
      show({
        message: t('removedItem', { name: item.label }),
        action: { label: t('undo'), onPress: () => void putBack(item) },
      });
  };

  return (
    <Screen title={t('title')} onRefresh={lists.refetch}>
      {lists.error ? <OfflineNote onRetry={() => void lists.refetch()} /> : null}
      <Segmented
        label={tl('sections')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'lists', label: tl('tabLists') },
          { value: 'passport', label: tl('tabPassport') },
        ]}
      />
      {tab === 'passport' ? (
        <Passport checklist={lists.data} />
      ) : (
        <>
          {items.length === 0 && canEdit ? (
            <Card>
              <Text variant="heading">{tl('startTitle')}</Text>
              <Text variant="body" tone="secondary">
                {tl('startBody')}
              </Text>
              <Button
                label={tl('startButton')}
                busy={busy === 'add'}
                onPress={() =>
                  void add(
                    CHECKLIST_GROUPS.flatMap((group) =>
                      suggestions(group).map((label) => ({ group, label })),
                    ),
                  )
                }
              />
            </Card>
          ) : null}
          {CHECKLIST_GROUPS.map((group) => (
            <List
              key={group}
              group={group}
              items={items.filter((item) => item.group === group)}
              // The card above offers them all at once while nothing is on the lists.
              suggestions={canEdit && items.length > 0 ? suggestions(group) : []}
              {...(canEdit
                ? {
                    onTick: (item: ChecklistItem) => void tick(item),
                    onRemove: (item: ChecklistItem) => void removeItem(item),
                    onAdd: async (label: string) => (await add([{ group, label }])).ok,
                  }
                : {})}
            />
          ))}
        </>
      )}
    </Screen>
  );
}

/** One checklist: its items, a row that opens a field to add more, and the usual items still missing. */
function List({
  group,
  items,
  suggestions,
  onTick,
  onRemove,
  onAdd,
}: {
  group: ChecklistGroup;
  items: readonly ChecklistItem[];
  suggestions: readonly string[];
  /** Left out for someone who can only see the trip. */
  onTick?: (item: ChecklistItem) => void;
  onRemove?: (item: ChecklistItem) => void;
  onAdd?: (label: string) => Promise<boolean>;
}) {
  const t = useTranslations('mobile.lists');
  const tl = useTranslations('listsPage');
  const theme = useTheme();
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [ideas, setIdeas] = useState(false);
  const name = t(`groups.${group}`);
  const done = items.filter((item) => item.done).length;

  const submit = async () => {
    const label = draft.trim();
    if (!label || !onAdd) return;
    setDraft('');
    // Not saved: the words come back, unless the next item is being typed already.
    if (!(await onAdd(label))) setDraft((now) => now || label);
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 }}>
        <Text variant="heading" accessibilityRole="header">
          {name}
        </Text>
        {items.length > 0 ? (
          <Text variant="caption" tone="secondary">
            {done === items.length ? t('allDone') : tl('progress', { done, total: items.length })}
          </Text>
        ) : null}
      </View>
      <Group>
        {items.map((item) => (
          <Row
            key={item.id}
            item={item}
            {...(onTick && !isWaiting(item) ? { onTick: () => onTick(item) } : {})}
            {...(onRemove && !isWaiting(item) ? { onRemove: () => onRemove(item) } : {})}
          />
        ))}
        {items.length === 0 && !onAdd ? <ListRow title={tl('emptyGroup')} /> : null}
        {onAdd && !typing ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('addIn', { group: name })}
            onPress={() => setTyping(true)}
            style={{
              minHeight: 56,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              paddingHorizontal: 16,
            }}
          >
            <Icon name="add" color={theme.color.text} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {t('newItem')}
            </Text>
          </PressableScale>
        ) : null}
        {onAdd && typing ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              gap: 8,
              paddingLeft: 16,
              paddingRight: 8,
              paddingVertical: 12,
            }}
          >
            <View style={{ flex: 1 }}>
              <TextField
                label={t('newItem')}
                placeholder={tl(`placeholders.${group}`)}
                value={draft}
                onChangeText={setDraft}
                maxLength={CHECKLIST_LABEL_MAX_LENGTH}
                autoFocus
                // One item after another: the keyboard stays until the field is left.
                submitBehavior="submit"
                returnKeyType="done"
                onSubmitEditing={() => void submit()}
                onEndEditing={() => {
                  if (!draft.trim()) setTyping(false);
                }}
              />
            </View>
            <IconButton
              icon="add"
              label={t('add')}
              disabled={!draft.trim()}
              onPress={() => void submit()}
            />
          </View>
        ) : null}
        {ideas
          ? suggestions.map((label) => (
              <ListRow
                key={label}
                title={label}
                trailing={
                  <IconButton
                    icon="add"
                    label={t('addSuggestion', { name: label })}
                    onPress={() => void onAdd?.(label)}
                  />
                }
              />
            ))
          : null}
      </Group>
      {suggestions.length > 0 ? (
        <Button
          label={ideas ? t('hideIdeas') : t('showIdeas')}
          variant="ghost"
          onPress={() => setIdeas(!ideas)}
        />
      ) : null}
    </View>
  );
}

function Row({
  item,
  onTick,
  onRemove,
}: {
  item: ChecklistItem;
  onTick?: () => void;
  onRemove?: () => void;
}) {
  const t = useTranslations('mobile.lists');
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: onRemove ? 6 : 0 }}>
      <PressableScale
        haptic="selection"
        accessibilityRole="checkbox"
        accessibilityLabel={item.label}
        accessibilityState={{ checked: item.done, disabled: !onTick }}
        disabled={!onTick}
        onPress={() => onTick?.()}
        containerStyle={{ flex: 1 }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          minHeight: 56,
          paddingLeft: 16,
          paddingRight: 8,
          paddingVertical: 10,
        }}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 8,
            borderWidth: 2,
            borderColor: item.done ? theme.color.primary : theme.color.textTertiary,
            backgroundColor: item.done ? theme.color.primary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {item.done ? <Icon name="check" size={16} color={theme.color.onPrimary} /> : null}
        </View>
        <Text
          variant="body"
          tone={item.done ? 'secondary' : 'primary'}
          style={{ flex: 1, textDecorationLine: item.done ? 'line-through' : 'none' }}
        >
          {item.label}
        </Text>
      </PressableScale>
      {onRemove ? (
        <IconButton
          icon="close"
          variant="plain"
          label={t('remove', { name: item.label })}
          onPress={onRemove}
        />
      ) : null}
    </View>
  );
}

/** This trip's stamps, each with its state in words, and a visa per country visited on any trip. */
function Passport({ checklist }: { checklist: Checklist }) {
  const t = useTranslations('mobile.lists');
  const tl = useTranslations('listsPage');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const visas = useQuery({
    queryKey: ['visas'],
    queryFn: async () => {
      const { data, error } = await api.GET('/v1/visas');
      if (error || !data) throw new Error('visas');
      return data.visas;
    },
  });
  const day = (date: string) => formatLocalDate(date.slice(0, 10), locale, { dateStyle: 'medium' });
  const earned = STAMPS.filter(([key]) => checklist.readiness[key]).length;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8 }}>
        <Text variant="heading" accessibilityRole="header">
          {t('stamps')}
        </Text>
        <Text variant="caption" tone="secondary">
          {tl('stampsCount', { earned, total: STAMPS.length })}
        </Text>
      </View>
      <Group>
        {STAMPS.map(([key, icon]) => {
          const got = checklist.readiness[key];
          const on = checklist.earnedOn[key];
          const state = got ? (on ? `${t('earned')}, ${day(on)}` : t('earned')) : t('notYet');
          return (
            <View
              key={key}
              accessible
              accessibilityLabel={`${t(`stampNames.${key}`)}: ${state}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                minHeight: 72,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  borderWidth: 2,
                  borderStyle: got ? 'solid' : 'dashed',
                  borderColor: got ? theme.color.cta : theme.color.outline,
                  alignItems: 'center',
                  justifyContent: 'center',
                  // Pressed by hand, like a real one.
                  transform: [{ rotate: got ? '-8deg' : '0deg' }],
                }}
              >
                <Icon name={icon} color={got ? theme.color.cta : theme.color.textTertiary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" tone={got ? 'primary' : 'secondary'}>
                  {t(`stampNames.${key}`)}
                </Text>
                <Text variant="caption" tone="secondary">
                  {state}
                </Text>
              </View>
              {got ? <Icon name="check" color={theme.color.text} /> : null}
            </View>
          );
        })}
      </Group>

      <Text variant="heading" accessibilityRole="header">
        {tl('visasTitle')}
      </Text>
      {visas.isPending ? <Skeleton height={72} /> : null}
      {visas.error && !visas.data ? <Failed onRetry={() => void visas.refetch()} /> : null}
      {visas.data?.length === 0 ? (
        <Card>
          <Text variant="body" tone="secondary">
            {t('noVisas')}
          </Text>
        </Card>
      ) : null}
      {visas.data && visas.data.length > 0 ? (
        <Group>
          {visas.data.map((visa) => (
            <View
              key={visa.countryCode}
              accessible
              accessibilityLabel={`${countryName(visa.countryCode, locale)}, ${visa.city}, ${day(visa.stampedAt)}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                minHeight: 64,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text style={{ fontSize: 28, lineHeight: 36 }} maxFontSizeMultiplier={1.2}>
                {flagEmoji(visa.countryCode)}
              </Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{countryName(visa.countryCode, locale)}</Text>
                <Text variant="caption" tone="secondary">
                  {`${visa.city} · ${day(visa.stampedAt)}`}
                </Text>
              </View>
            </View>
          ))}
        </Group>
      ) : null}
      <Text variant="caption" tone="secondary">
        {t('passportBody')}
      </Text>
    </>
  );
}
