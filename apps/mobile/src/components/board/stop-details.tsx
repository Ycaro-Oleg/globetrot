/**
 * One stop, full height over the board: nights, its place in the order, visited, directions, notes, photos, places to
 * see and to-dos, and removing it. Everything here also works without the map and with a screen reader. Someone who
 * can only look sees the same, without the controls.
 */
import { useState } from 'react';
import { Linking, Switch, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { flagEmoji } from '../../lib/flags';
import { indexOfStop, MAX_NIGHTS, moveStop, patchStop, type Stop } from '../../lib/route';
import { useTheme } from '../../lib/theme';
import type { RouteEdits } from '../../lib/use-route';
import { IconButton } from '../icon-button';
import { Group, ListRow } from '../list-row';
import { PressableScale } from '../pressable-scale';
import { Screen } from '../screen';
import { Text } from '../text';
import { SaveStatus } from './save-status';
import { StopLists } from './stop-lists';
import { StopPhotos } from './stop-photos';

const NOTE_MAX = 500;

/** The phone's maps app, with the way there from where the person is. */
export const directionsUrl = (stop: Pick<Stop, 'latitude' | 'longitude'>) =>
  `https://www.google.com/maps/dir/?api=1&destination=${stop.latitude},${stop.longitude}`;

export function StopDetails({
  stop,
  index,
  count,
  route,
  canEdit,
  onBack,
  onUndo,
  onRemove,
}: {
  stop: Stop;
  index: number;
  count: number;
  route: Pick<RouteEdits, 'change' | 'canUndo' | 'save' | 'flush' | 'seal'>;
  canEdit: boolean;
  onBack: () => void;
  onUndo: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('mobile.board');
  const board = useTranslations('mapBoard');
  const key = stop.placeKey;
  const edit = (patch: Partial<Stop> | ((now: Stop) => Partial<Stop>)) =>
    route.change((stops) => patchStop(stops, key, patch));
  const move = (by: -1 | 1) =>
    route.change((stops) => moveStop(stops, indexOfStop(stops, key), by));
  const nights = t('nights', { count: stop.nights });
  const place = stop.name;

  return (
    <Screen
      title={place}
      onBack={onBack}
      actions={
        canEdit ? (
          <IconButton
            icon="undo"
            variant="plain"
            label={t('undo')}
            disabled={!route.canUndo}
            onPress={onUndo}
          />
        ) : null
      }
    >
      <View style={{ gap: 2 }}>
        <Text variant="body" tone="secondary">
          {[flagEmoji(stop.countryCode ?? ''), stop.region].filter(Boolean).join(' ')}
        </Text>
        {canEdit ? (
          <SaveStatus save={route.save} onRetry={() => void route.flush()} />
        ) : (
          <Text variant="caption" tone="secondary">
            {t('viewOnly')}
          </Text>
        )}
      </View>

      <Group>
        <ListRow
          icon="stay"
          title={t('nightsLabel')}
          detail={nights}
          trailing={
            canEdit ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <IconButton
                  icon="minus"
                  label={t('fewerNights', { place })}
                  disabled={stop.nights === 0}
                  onPress={() => edit((now) => ({ nights: now.nights - 1 }))}
                />
                <IconButton
                  icon="add"
                  label={t('moreNights', { place })}
                  disabled={stop.nights >= MAX_NIGHTS}
                  onPress={() => edit((now) => ({ nights: now.nights + 1 }))}
                />
              </View>
            ) : undefined
          }
        />
        <ListRow
          icon="route"
          title={t('order')}
          detail={t('position', { index: index + 1, count })}
          trailing={
            canEdit ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <IconButton
                  icon="up"
                  label={t('up', { place })}
                  disabled={index === 0}
                  onPress={() => move(-1)}
                />
                <IconButton
                  icon="down"
                  label={t('down', { place })}
                  disabled={index === count - 1}
                  onPress={() => move(1)}
                />
              </View>
            ) : undefined
          }
        />
        {canEdit ? (
          <VisitedRow
            place={place}
            visited={stop.visited}
            onChange={(visited) => edit({ visited })}
          />
        ) : stop.visited ? (
          <ListRow icon="check" title={t('visited')} />
        ) : null}
        <ListRow
          icon="directions"
          title={t('directions')}
          detail={t('directionsHint')}
          onPress={() => void Linking.openURL(directionsUrl(stop)).catch(() => undefined)}
        />
      </Group>

      {canEdit ? (
        <Notes
          place={place}
          note={stop.note}
          placeholder={board('card.notesPlaceholder')}
          onChange={(note) =>
            route.change((stops) => patchStop(stops, key, { note: note || null }), `note:${key}`)
          }
          onDone={() => {
            route.seal();
            void route.flush();
          }}
        />
      ) : stop.note ? (
        <View style={{ gap: 4 }}>
          <Text variant="heading" accessibilityRole="header">
            {t('note')}
          </Text>
          <Text variant="body">{stop.note}</Text>
        </View>
      ) : null}

      <StopPhotos
        stopName={place}
        photos={stop.photos}
        onChange={canEdit ? (next) => edit((now) => ({ photos: next(now.photos) })) : undefined}
      />
      <StopLists
        spots={stop.spots}
        todos={stop.todos}
        onSpots={canEdit ? (next) => edit((now) => ({ spots: next(now.spots) })) : undefined}
        onTodos={canEdit ? (next) => edit((now) => ({ todos: next(now.todos) })) : undefined}
      />

      {canEdit ? (
        <Group>
          <ListRow icon="remove" danger title={t('remove', { place })} onPress={onRemove} />
        </Group>
      ) : null}
    </Screen>
  );
}

/** Text saved as it is typed; one run of typing is one step of Undo. */
function Notes({
  place,
  note,
  placeholder,
  onChange,
  onDone,
}: {
  place: string;
  note: string | null;
  placeholder: string;
  onChange: (note: string) => void;
  onDone: () => void;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile.board');
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="heading" accessibilityRole="header">
        {t('note')}
      </Text>
      <TextInput
        multiline
        maxLength={NOTE_MAX}
        value={note ?? ''}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onDone();
        }}
        placeholder={placeholder}
        placeholderTextColor={theme.color.textSecondary}
        accessibilityLabel={`${t('note')}: ${place}`}
        textAlignVertical="top"
        maxFontSizeMultiplier={1.8}
        style={{
          minHeight: 104,
          borderRadius: theme.radius.input,
          borderWidth: focused ? 2 : 1,
          borderColor: focused ? theme.color.text : theme.color.outline,
          backgroundColor: theme.color.card,
          paddingHorizontal: 16,
          paddingVertical: 12,
          color: theme.color.text,
          fontFamily: theme.font.body,
          fontSize: 16,
        }}
      />
    </View>
  );
}

/** The whole row turns it on and off; a screen reader meets one switch, not two. */
function VisitedRow({
  place,
  visited,
  onChange,
}: {
  place: string;
  visited: boolean;
  onChange: (visited: boolean) => void;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile.board');
  return (
    <PressableScale
      haptic="selection"
      onPress={() => onChange(!visited)}
      accessibilityRole="switch"
      accessibilityLabel={t('markVisited', { place })}
      accessibilityState={{ checked: visited }}
    >
      <ListRow
        icon="check"
        title={t('visited')}
        trailing={
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Switch
              value={visited}
              trackColor={{ false: theme.color.track, true: theme.color.savings }}
              thumbColor={theme.color.card}
            />
          </View>
        }
      />
    </PressableScale>
  );
}
