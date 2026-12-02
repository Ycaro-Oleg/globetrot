/**
 * The stop card's lists: places to see (kept with the stop, and offered on the itinerary) and to-dos, each with a
 * tick and a remove, and a field to add one. Edits go through the board's undo and autosave.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useTheme } from '../../lib/theme';
import { PressableScale } from '../pressable-scale';
import { Text } from '../text';
import { TextField } from '../text-field';

type Item = { label: string; done: boolean };

function ItemList({
  title,
  addLabel,
  items,
  onChange,
}: {
  title: string;
  addLabel: string;
  items: readonly Item[];
  onChange: (next: Item[]) => void;
}) {
  const t = useTranslations('mobile.board');
  const theme = useTheme();
  const [draft, setDraft] = useState('');
  const submit = () => {
    const label = draft.trim();
    if (!label || items.length >= 30) return;
    onChange([...items, { label, done: false }]);
    setDraft('');
  };
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" tone="secondary">
        {title}
      </Text>
      {items.map((item, index) => (
        <View
          key={`${item.label}-${index}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}
        >
          <PressableScale
            haptic="selection"
            accessibilityRole="checkbox"
            accessibilityLabel={item.label}
            accessibilityState={{ checked: item.done }}
            onPress={() =>
              onChange(items.map((it, i) => (i === index ? { ...it, done: !it.done } : it)))
            }
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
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
            accessibilityLabel={t('removeItem', { name: item.label })}
            onPress={() => onChange(items.filter((_, i) => i !== index))}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text variant="bodyStrong">✕</Text>
          </PressableScale>
        </View>
      ))}
      <TextField
        label={addLabel}
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={submit}
        returnKeyType="done"
        maxLength={120}
      />
    </View>
  );
}

export function StopLists({
  spots,
  todos,
  onSpots,
  onTodos,
}: {
  spots: readonly {
    name: string;
    kind?: string | undefined;
    latitude: number | null;
    longitude: number | null;
    done: boolean;
  }[];
  todos: readonly { text: string; done: boolean }[];
  onSpots: (
    next: {
      name: string;
      latitude: number | null;
      longitude: number | null;
      done: boolean;
      kind?: string;
    }[],
  ) => void;
  onTodos: (next: { text: string; done: boolean }[]) => void;
}) {
  const t = useTranslations('mobile.board');
  return (
    <View style={{ gap: 14 }}>
      <ItemList
        title={t('spots')}
        addLabel={t('newSpot')}
        items={spots.map((s) => ({ label: s.name, done: s.done }))}
        onChange={(next) =>
          onSpots(
            next.map((item) => {
              const old = spots.find((s) => s.name === item.label);
              return {
                name: item.label,
                latitude: old?.latitude ?? null,
                longitude: old?.longitude ?? null,
                done: item.done,
                ...(old?.kind ? { kind: old.kind } : {}),
              };
            }),
          )
        }
      />
      <ItemList
        title={t('todos')}
        addLabel={t('newTodo')}
        items={todos.map((x) => ({ label: x.text, done: x.done }))}
        onChange={(next) => onTodos(next.map((item) => ({ text: item.label, done: item.done })))}
      />
    </View>
  );
}
