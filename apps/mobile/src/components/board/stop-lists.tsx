/**
 * A stop's lists: places to see (kept with the stop, and offered on the itinerary) and to-dos, each with a tick and a
 * remove, and a field to add one. Edits go through the board's undo and autosave; removing one offers it back.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import type { Stop } from '../../lib/route';
import { useTheme } from '../../lib/theme';
import { Icon } from '../icon';
import { IconButton } from '../icon-button';
import { PressableScale } from '../pressable-scale';
import { useSnackbar } from '../snackbar';
import { Text } from '../text';
import { TextField } from '../text-field';

const MAX_ITEMS = 30;
const KINDS = ['stay', 'food', 'sight', 'shop', 'transport', 'other'] as const;
const kindOf = (kind: string | undefined) => KINDS.find((known) => known === kind);

/** An edit is a function over the list as it is when it runs, so Undo in the snackbar never brings back old data. */
type Edit<Item> = (change: (items: readonly Item[]) => readonly Item[]) => void;

function ItemList<Item extends { done: boolean }>({
  title,
  addLabel,
  items,
  nameOf,
  detailOf,
  create,
  onEdit,
}: {
  title: string;
  addLabel: string;
  items: readonly Item[];
  nameOf: (item: Item) => string;
  detailOf?: (item: Item) => string | null;
  create: (name: string) => Item;
  /** Absent for someone who can only look. */
  onEdit: Edit<Item> | undefined;
}) {
  const t = useTranslations('mobile.board');
  const theme = useTheme();
  const { show } = useSnackbar();
  const [draft, setDraft] = useState('');
  const submit = () => {
    const name = draft.trim();
    if (!name || items.length >= MAX_ITEMS) return;
    onEdit?.((now) => [...now, create(name)]);
    setDraft('');
  };
  const remove = (item: Item, index: number) => {
    onEdit?.((now) => now.filter((_, i) => i !== index));
    show({
      message: t('itemRemoved', { name: nameOf(item) }),
      action: {
        label: t('undo'),
        onPress: () => onEdit?.((now) => [...now.slice(0, index), item, ...now.slice(index)]),
      },
    });
  };
  if (!onEdit && items.length === 0) return null;
  return (
    <View style={{ gap: 4 }}>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {items.map((item, index) => {
        const name = nameOf(item);
        const detail = detailOf?.(item);
        return (
          <View key={`${name}-${index}`} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <PressableScale
              haptic="selection"
              disabled={!onEdit}
              accessibilityRole="checkbox"
              accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
              accessibilityState={{ checked: item.done, disabled: !onEdit }}
              onPress={() =>
                onEdit?.((now) =>
                  now.map((it, i) => (i === index ? { ...it, done: !it.done } : it)),
                )
              }
              containerStyle={{ flex: 1 }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 48,
                paddingVertical: 6,
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 7,
                  borderWidth: 2,
                  borderColor: theme.color.text,
                  backgroundColor: item.done ? theme.color.primary : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {item.done ? (
                  <Icon name="check" size={16} strokeWidth={3} color={theme.color.onPrimary} />
                ) : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  variant="body"
                  style={{ textDecorationLine: item.done ? 'line-through' : 'none' }}
                >
                  {name}
                </Text>
                {detail ? (
                  <Text variant="caption" tone="secondary">
                    {detail}
                  </Text>
                ) : null}
              </View>
            </PressableScale>
            {onEdit ? (
              <IconButton
                icon="close"
                variant="plain"
                label={t('removeItem', { name })}
                onPress={() => remove(item, index)}
              />
            ) : null}
          </View>
        );
      })}
      {onEdit && items.length < MAX_ITEMS ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 4 }}>
          <View style={{ flex: 1 }}>
            <TextField
              label={addLabel}
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={submit}
              submitBehavior="submit"
              returnKeyType="done"
              maxLength={120}
            />
          </View>
          <View style={{ paddingBottom: 2 }}>
            <IconButton
              icon="add"
              label={`${t('add')}: ${draft.trim() || title}`}
              disabled={draft.trim() === ''}
              onPress={submit}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function StopLists({
  spots,
  todos,
  onSpots,
  onTodos,
}: {
  spots: Stop['spots'];
  todos: Stop['todos'];
  onSpots?: Edit<Stop['spots'][number]> | undefined;
  onTodos?: Edit<Stop['todos'][number]> | undefined;
}) {
  const t = useTranslations('mobile.board');
  const kinds = useTranslations('mapBoard.card.kinds');
  return (
    <>
      <ItemList
        title={t('spots')}
        addLabel={t('newSpot')}
        items={spots}
        nameOf={(spot) => spot.name}
        detailOf={(spot) => {
          const kind = kindOf(spot.kind);
          return kind && kind !== 'sight' ? kinds(kind) : null;
        }}
        create={(name) => ({ name, latitude: null, longitude: null, done: false })}
        onEdit={onSpots}
      />
      <ItemList
        title={t('todos')}
        addLabel={t('newTodo')}
        items={todos}
        nameOf={(todo) => todo.text}
        create={(text) => ({ text, done: false })}
        onEdit={onTodos}
      />
    </>
  );
}
