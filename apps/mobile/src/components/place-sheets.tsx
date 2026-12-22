/**
 * The itinerary's sheets: everything about one place (move it to a day, directions, edit, remove) and adding one to a
 * day, typed or picked from the map's pins and the ideas near the stop.
 */
import { directionsUrl, type BoardDay, type BoardPlace } from '@globetrot/client-core';
import { DAY_PLACE_NAME_MAX_LENGTH, spotMinutes } from '@globetrot/domain';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useTranslations } from 'use-intl';
import type { ActionResult } from '../lib/use-action';
import type { NewPlace } from '../lib/use-day-plan';
import { useLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Button } from './button';
import { ChoiceChips } from './choice-chips';
import { dayInWords, useDuration } from './day-section';
import { IconButton } from './icon-button';
import { Group, ListRow } from './list-row';
import { FieldError } from './screen';
import { Sheet } from './sheet';
import { Skeleton } from './states';
import { Text } from './text';
import { TextField } from './text-field';

const DURATIONS = [30, 60, 90, 120, 180, 240, 480];

export type PlanStop = {
  id: string;
  name: string;
  spots: readonly { name: string; kind?: string | undefined }[];
};

/** Why a write in a sheet did not work: the snackbar would be under the sheet. */
function useRefusal() {
  const t = useTranslations('daysPage');
  const tc = useTranslations('mobile.common');
  return (result: ActionResult<unknown>) =>
    result.ok ? null : result.code ? t('actionError') : tc('offline');
}

function DurationChips({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useTranslations('daysPage');
  const duration = useDuration();
  const all = DURATIONS.includes(value) ? DURATIONS : [...DURATIONS, value].sort((a, b) => a - b);
  return (
    <ChoiceChips
      label={t('fHours')}
      value={value}
      onChange={onChange}
      options={all.map((minutes) => ({ value: minutes, label: duration(minutes) }))}
    />
  );
}

export function PlaceSheet({
  place,
  onClose,
  ...rest
}: {
  /** Closed when null. */
  place: BoardPlace | null;
  onClose: () => void;
  days: readonly BoardDay[];
  stopName: (id: string | null) => string;
  onMove: (place: BoardPlace, day: number | null) => void;
  onRemove: (place: BoardPlace) => void;
  onEdit: (
    place: BoardPlace,
    next: Pick<NewPlace, 'name' | 'minutes'>,
  ) => Promise<ActionResult<unknown>>;
}) {
  // Remounted per place, so each opens on its menu.
  return place ? <OnePlace key={place.id} place={place} onClose={onClose} {...rest} /> : null;
}

function OnePlace({
  place,
  onClose,
  days,
  stopName,
  onMove,
  onRemove,
  onEdit,
}: Omit<Parameters<typeof PlaceSheet>[0], 'place'> & { place: BoardPlace }) {
  const t = useTranslations('daysPage');
  const td = useTranslations('mobile.days');
  const tr = useTranslations('todayPage.road');
  const tc = useTranslations('mobile.common');
  const { locale } = useLocale();
  const refusal = useRefusal();
  const [view, setView] = useState<'menu' | 'move' | 'edit'>('menu');
  const [name, setName] = useState(place.name);
  const [minutes, setMinutes] = useState(place.minutes);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return setError(t('fError'));
    if (name.trim() === place.name && minutes === place.minutes) return onClose();
    setError(null);
    setSaving(true);
    const result = await onEdit(place, { name: name.trim(), minutes });
    setSaving(false);
    if (result.ok) onClose();
    else setError(refusal(result));
  };

  if (view === 'edit')
    return (
      <Sheet
        open
        onClose={onClose}
        title={td('editTitle')}
        footer={<Button label={tc('save')} busy={saving} onPress={() => void save()} />}
      >
        <TextField
          label={t('fName')}
          value={name}
          onChangeText={setName}
          maxLength={DAY_PLACE_NAME_MAX_LENGTH}
        />
        <DurationChips value={minutes} onChange={setMinutes} />
        <FieldError message={error} />
      </Sheet>
    );

  if (view === 'move') {
    const here = (day: number | null) => (place.day === day ? td('here') : null);
    const go = (day: number | null) => {
      onClose();
      if (day !== place.day) onMove(place, day);
    };
    return (
      <Sheet open onClose={onClose} title={t('moveLabel', { name: place.name })}>
        <Group>
          <ListRow title={t('tray')} value={here(null)} onPress={() => go(null)} />
          {days.map((day) => (
            <ListRow
              key={day.index}
              title={t('dayLabel', { index: day.index })}
              detail={[day.date ? dayInWords(day.date, locale) : null, stopName(day.stopId)]
                .filter(Boolean)
                .join(' · ')}
              value={here(day.index)}
              onPress={() => go(day.index)}
            />
          ))}
        </Group>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={onClose} title={place.name}>
      <Group>
        <ListRow icon="calendar" title={td('move')} onPress={() => setView('move')} />
        <ListRow
          icon="directions"
          title={tr('directions')}
          onPress={() => {
            onClose();
            void Linking.openURL(
              directionsUrl(place.name, stopName(place.destinationId) || null),
            ).catch(() => undefined);
          }}
        />
        <ListRow icon="note" title={td('edit')} onPress={() => setView('edit')} />
        <ListRow
          icon="remove"
          title={td('remove')}
          danger
          onPress={() => {
            onClose();
            onRemove(place);
          }}
        />
      </Group>
    </Sheet>
  );
}

export function AddPlaceSheet({
  open,
  ...rest
}: {
  open: boolean;
  onClose: () => void;
  tripId: string;
  days: readonly BoardDay[];
  stops: readonly PlanStop[];
  places: readonly BoardPlace[];
  /** The day it was opened from; null is "No day". */
  day: number | null;
  onAdd: (place: NewPlace, day: number | null) => Promise<ActionResult<{ landed: number | null }>>;
}) {
  return open ? <AddPlace {...rest} /> : null;
}

function AddPlace({
  onClose,
  tripId,
  days,
  stops,
  places,
  day: startDay,
  onAdd,
}: Omit<Parameters<typeof AddPlaceSheet>[0], 'open'>) {
  const t = useTranslations('daysPage');
  const td = useTranslations('mobile.days');
  const { locale } = useLocale();
  const { api } = useSession();
  const refusal = useRefusal();
  const duration = useDuration();
  const [day, setDay] = useState(startDay);
  const [pickedStop, setPickedStop] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  /** The name on its way: one at a time, so the plan each answer brings is whole. */
  const [adding, setAdding] = useState<string | null>(null);

  // A day belongs to a stop; only a place without a day needs the question.
  const stopId = days.find((d) => d.index === day)?.stopId ?? pickedStop ?? stops[0]?.id ?? null;
  const stop = stops.find((s) => s.id === stopId);
  const ideas = useQuery({
    queryKey: ['day-ideas', tripId, locale],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data, error: failure } = await api.GET('/v1/trips/{id}/day-ideas', {
        params: { path: { id: tripId }, query: { language: locale } },
      });
      if (failure || !data) throw new Error('day-ideas');
      return data.stops;
    },
  });
  const planned = new Set(
    places.filter((p) => p.destinationId === stopId).map((p) => p.name.toLowerCase()),
  );
  const fresh = (one: { name: string }) => !planned.has(one.name.toLowerCase());
  const pins = (stop?.spots ?? [])
    .filter((spot) => spot.kind !== 'stay' && spot.kind !== 'transport')
    .map((spot) => ({ name: spot.name, minutes: spotMinutes(spot.kind ?? 'sight') }))
    .filter(fresh);
  const near = ideas.data?.find((entry) => entry.stopId === stopId);
  const nearby = (near?.ideas ?? []).filter(fresh);
  const dayName = (index: number | null) => (index === null ? t('tray') : t('dayLabel', { index }));

  const put = async (place: { name: string; minutes: number }) => {
    setError(null);
    setAdding(place.name);
    const result = await onAdd({ ...place, destinationId: stopId }, day);
    setAdding(null);
    if (!result.ok) {
      setError(refusal(result));
      return false;
    }
    setAdded(t('moved', { name: place.name, target: dayName(result.data?.landed ?? null) }));
    return true;
  };
  const submit = async () => {
    if (!name.trim()) return setError(t('fError'));
    if (await put({ name: name.trim(), minutes })) onClose();
  };

  const list = (title: string, rows: readonly { name: string; minutes: number }[]) => (
    <View style={{ gap: 8 }}>
      <Text variant="label" accessibilityRole="header">
        {title}
      </Text>
      <Group>
        {rows.map((row) => (
          <ListRow
            key={row.name}
            title={row.name}
            detail={duration(row.minutes)}
            trailing={
              <IconButton
                icon="add"
                label={`${row.name}: ${td('addTo', { day: dayName(day) })}`}
                disabled={adding !== null}
                onPress={() => void put(row)}
              />
            }
          />
        ))}
      </Group>
    </View>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('addPlace')}
      footer={
        <Button
          label={t('addPlace')}
          busy={adding !== null}
          disabled={!name.trim()}
          onPress={() => void submit()}
        />
      }
    >
      <ChoiceChips
        row
        label={td('dayField')}
        value={day}
        onChange={setDay}
        options={[
          { value: null as number | null, label: t('tray') },
          ...days.map((d) => ({
            value: d.index as number | null,
            label: t('dayLabel', { index: d.index }),
            ...(d.stop ? { hint: d.stop.name } : {}),
          })),
        ]}
      />
      {day === null && stops.length > 1 ? (
        <ChoiceChips
          label={t('fStop')}
          value={stopId}
          onChange={setPickedStop}
          options={stops.map((s) => ({ value: s.id as string | null, label: s.name }))}
        />
      ) : null}
      <TextField
        label={t('fName')}
        placeholder={t('fNamePh')}
        value={name}
        onChangeText={setName}
        maxLength={DAY_PLACE_NAME_MAX_LENGTH}
        returnKeyType="done"
      />
      {name.trim() ? <DurationChips value={minutes} onChange={setMinutes} /> : null}
      <FieldError message={error} />
      {added ? (
        <Text variant="label" tone="savings" accessibilityLiveRegion="polite">
          {added}
        </Text>
      ) : null}
      {pins.length > 0 ? list(t('ideasFromMap', { stop: stop?.name ?? '' }), pins) : null}
      {ideas.isPending && stops.length > 0 ? <Skeleton height={120} /> : null}
      {nearby.length > 0 ? (
        <>
          {list(t('ideasFor', { stop: stop?.name ?? '' }), nearby)}
          <Text variant="caption" tone="secondary">
            {near?.source === 'provider' && near.attribution ? near.attribution : t('ideasBuiltIn')}
          </Text>
        </>
      ) : null}
    </Sheet>
  );
}
