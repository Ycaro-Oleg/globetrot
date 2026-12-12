/**
 * The map board on the phone (#238): the trip's route on a native map with airmail arcs, and below it the same
 * route as a list (the non-map path): move a stop up or down, nights, visited, notes, remove. Add a stop by search
 * or with the crosshair ("Pin here"). Every change can be undone and saves itself when you pause.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Modal, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { mapAvailable, MapView } from '../components/board/map-view';
import { StopLists } from '../components/board/stop-lists';
import { StopPhotos } from '../components/board/stop-photos';
import { Button } from '../components/button';
import { PressableScale } from '../components/pressable-scale';
import { Loading } from '../components/states';
import { Text } from '../components/text';
import { flagEmoji } from '../lib/flags';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip } from '../lib/queries';
import { addStop, moveStop, removeStop, updateStop } from '../lib/route';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useRoute } from '../lib/use-route';

function IconButton({
  label,
  glyph,
  onPress,
  disabled,
}: {
  label: string;
  glyph: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.nested,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text variant="bodyStrong" style={{ lineHeight: 20 }}>
        {glyph}
      </Text>
    </PressableScale>
  );
}

export default function Board() {
  const t = useTranslations('mobile.board');
  const tc = useTranslations('mobile.common');
  const theme = useTheme();
  const { locale } = useLocale();
  const { api } = useSession();
  const { trip, loading: tripLoading } = useCurrentTrip();
  const route = useRoute(trip?.id ?? null);
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [pinMode, setPinMode] = useState(false);
  const [center, setCenter] = useState<{ latitude: number; longitude: number } | null>(null);

  const results = useQuery({
    queryKey: ['places', query, locale],
    enabled: query.trim().length >= 2,
    queryFn: async () => {
      const { data } = await api.GET('/v1/places/search', {
        params: { query: { query: query.trim(), language: locale } },
      });
      return data?.places ?? [];
    },
  });

  const pinHere = async () => {
    if (!center) return;
    const { data } = await api.GET('/v1/places/reverse', {
      params: {
        query: { latitude: center.latitude, longitude: center.longitude, language: locale },
      },
    });
    const place = (data as { place?: Parameters<typeof addStop>[1] } | undefined)?.place;
    if (place) route.change((stops) => addStop(stops, place));
    setPinMode(false);
  };

  if (tripLoading || route.loading) return <Loading />;
  const stop = selected !== null ? route.stops[selected] : undefined;
  const saveLabel =
    route.save === 'saving'
      ? t('saving')
      : route.save === 'saved'
        ? t('saved')
        : route.save === 'failed'
          ? t('saveFailed')
          : '';

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.page }}>
      {mapAvailable ? (
        <View style={{ flex: 1 }}>
          <MapView
            stops={route.stops}
            selected={selected}
            onSelect={setSelected}
            onCenter={setCenter}
            pinMode={pinMode}
          />
        </View>
      ) : null}
      <SafeAreaView
        edges={['top']}
        style={{ position: mapAvailable ? 'absolute' : 'relative', top: 0, left: 0, right: 0 }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 16,
            paddingTop: 8,
          }}
        >
          <IconButton label={tc('back')} glyph="←" onPress={() => router.back()} />
          <View
            style={{
              flex: 1,
              backgroundColor: theme.color.card,
              borderRadius: 22,
              paddingHorizontal: 16,
              minHeight: 44,
              justifyContent: 'center',
            }}
          >
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('search')}
              placeholderTextColor={theme.color.textTertiary}
              accessibilityLabel={t('search')}
              style={{
                fontFamily: theme.font.body,
                fontSize: 16,
                color: theme.color.text,
                minHeight: 44,
              }}
            />
          </View>
          <IconButton label={t('undo')} glyph="↶" onPress={route.undo} disabled={!route.canUndo} />
        </View>
        {query.trim().length >= 2 ? (
          <View
            style={{
              marginHorizontal: 16,
              marginTop: 8,
              backgroundColor: theme.color.card,
              borderRadius: 20,
              padding: 8,
            }}
          >
            {(results.data ?? []).length === 0 && !results.isLoading ? (
              <Text variant="body" tone="secondary" style={{ padding: 12 }}>
                {t('noResults')}
              </Text>
            ) : null}
            {(results.data ?? []).slice(0, 6).map((place) => (
              <PressableScale
                key={place.key}
                haptic="light"
                accessibilityRole="button"
                accessibilityLabel={`${t('add')} ${place.name}`}
                onPress={() => {
                  route.change((stops) => addStop(stops, place));
                  setQuery('');
                }}
                style={{
                  minHeight: 48,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: 12,
                }}
              >
                <Text accessibilityElementsHidden importantForAccessibility="no">
                  {flagEmoji(place.countryCode ?? '')}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{place.name}</Text>
                  {place.region ? (
                    <Text variant="caption" tone="secondary">
                      {place.region}
                    </Text>
                  ) : null}
                </View>
                <Text variant="label" tone="cta">
                  {t('add')}
                </Text>
              </PressableScale>
            ))}
          </View>
        ) : null}
      </SafeAreaView>

      <SafeAreaView
        edges={['bottom']}
        style={{
          backgroundColor: theme.color.card,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          maxHeight: mapAvailable ? '45%' : undefined,
          flex: mapAvailable ? undefined : 1,
          paddingTop: 12,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 8 }}>
          <Text variant="heading" style={{ flex: 1 }}>
            {t('stops')}
          </Text>
          <Text
            variant="caption"
            tone={route.save === 'failed' ? 'danger' : 'tertiary'}
            accessibilityLiveRegion="polite"
          >
            {saveLabel}
          </Text>
        </View>
        {!mapAvailable ? (
          <Text variant="caption" tone="secondary" style={{ paddingHorizontal: 20, paddingTop: 4 }}>
            {t('listOnly')}
          </Text>
        ) : null}
        {mapAvailable ? (
          <View style={{ paddingHorizontal: 20, paddingTop: 10, gap: 8 }}>
            {pinMode ? (
              <View style={{ gap: 8 }}>
                <Text variant="caption" tone="secondary">
                  {t('pinMode')}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Button label={t('pinHere')} onPress={() => void pinHere()} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={tc('cancel')}
                      variant="secondary"
                      onPress={() => setPinMode(false)}
                    />
                  </View>
                </View>
              </View>
            ) : (
              <Button label={t('pinHere')} variant="secondary" onPress={() => setPinMode(true)} />
            )}
          </View>
        ) : null}
        <FlatList
          data={route.stops as Parameters<typeof addStop>[0][number][]}
          keyExtractor={(item) => item.placeKey}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={
            <Text variant="body" tone="secondary" style={{ padding: 8 }}>
              {t('empty')}
            </Text>
          }
          renderItem={({ item, index }) => {
            const isSelected = selected === index;
            return (
              <View
                style={{
                  borderRadius: 20,
                  padding: 14,
                  gap: 10,
                  backgroundColor: isSelected ? theme.color.primaryTint : theme.color.nested,
                }}
              >
                <PressableScale
                  onPress={() => setSelected(isSelected ? null : index)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isSelected }}
                  accessibilityLabel={`${index + 1}. ${item.name}, ${t('nights', { count: item.nights })}${item.visited ? `, ${t('visited')}` : ''}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}
                >
                  <View
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 15,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: item.visited ? theme.color.savings : theme.color.cta,
                    }}
                  >
                    <Text variant="label" style={{ color: '#FFFFFF' }}>
                      {item.visited ? '✓' : index + 1}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">
                      {flagEmoji(item.countryCode ?? '')} {item.name}
                    </Text>
                    <Text variant="caption" tone="secondary">
                      {t('nights', { count: item.nights })}
                    </Text>
                  </View>
                </PressableScale>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <IconButton
                    label={t('fewerNights', { place: item.name })}
                    glyph="−"
                    onPress={() =>
                      route.change((s) => updateStop(s, index, { nights: item.nights - 1 }))
                    }
                    disabled={item.nights === 0}
                  />
                  <IconButton
                    label={t('moreNights', { place: item.name })}
                    glyph="+"
                    onPress={() =>
                      route.change((s) => updateStop(s, index, { nights: item.nights + 1 }))
                    }
                  />
                  <IconButton
                    label={t('up', { place: item.name })}
                    glyph="↑"
                    onPress={() => route.change((s) => moveStop(s, index, -1))}
                    disabled={index === 0}
                  />
                  <IconButton
                    label={t('down', { place: item.name })}
                    glyph="↓"
                    onPress={() => route.change((s) => moveStop(s, index, 1))}
                    disabled={index === route.stops.length - 1}
                  />
                  <IconButton
                    label={t('markVisited', { place: item.name })}
                    glyph={item.visited ? '★' : '☆'}
                    onPress={() =>
                      route.change((s) => updateStop(s, index, { visited: !item.visited }))
                    }
                  />
                  <IconButton
                    label={t('remove', { place: item.name })}
                    glyph="✕"
                    onPress={() => {
                      setSelected(null);
                      route.change((s) => removeStop(s, index));
                    }}
                  />
                </View>
                {isSelected && stop ? (
                  <View style={{ gap: 14 }}>
                    <TextInput
                      multiline
                      maxLength={500}
                      defaultValue={item.note ?? ''}
                      placeholder={t('note')}
                      accessibilityLabel={`${t('note')}: ${item.name}`}
                      placeholderTextColor={theme.color.textTertiary}
                      onEndEditing={(event) =>
                        route.change((s) =>
                          updateStop(s, index, { note: event.nativeEvent.text.trim() || null }),
                        )
                      }
                      style={{
                        minHeight: 64,
                        borderRadius: 14,
                        padding: 12,
                        backgroundColor: theme.color.card,
                        color: theme.color.text,
                        fontFamily: theme.font.body,
                        fontSize: 15,
                      }}
                    />

                    <StopPhotos
                      stopName={item.name}
                      photos={item.photos}
                      onChange={(photos) => route.change((s) => updateStop(s, index, { photos }))}
                    />
                    <StopLists
                      spots={item.spots}
                      todos={item.todos}
                      onSpots={(spots) => route.change((s) => updateStop(s, index, { spots }))}
                      onTodos={(todos) => route.change((s) => updateStop(s, index, { todos }))}
                    />
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      </SafeAreaView>

      <Modal
        visible={route.stamped.length > 0}
        transparent
        animationType="fade"
        onRequestClose={route.clearStamped}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: '#00000066',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <View
            style={{
              backgroundColor: theme.color.card,
              borderRadius: 28,
              padding: 24,
              gap: 12,
              width: '100%',
            }}
            accessibilityViewIsModal
          >
            <Text
              style={{ fontSize: 48, lineHeight: 56, textAlign: 'center' }}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              {route.stamped.map(flagEmoji).join(' ')}
            </Text>
            <Text variant="title" style={{ textAlign: 'center' }}>
              {t('stamp', { country: route.stamped.join(', ') })}
            </Text>
            <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>
              {t('stampBody')}
            </Text>
            <Button label={t('close')} onPress={route.clearStamped} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
