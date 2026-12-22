/** The search over the map: a field in the header and, under it, the places found. One tap adds a stop. */
import type { ComponentRef, Ref } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { flagEmoji } from '../../lib/flags';
import { usePlaces, type FoundPlace } from '../../lib/use-places';
import { useTheme } from '../../lib/theme';
import { Button } from '../button';
import { Icon } from '../icon';
import { IconButton } from '../icon-button';
import { PressableScale } from '../pressable-scale';
import { Text } from '../text';

const shadow = '0 4px 14px rgba(17, 17, 17, 0.16)';

export function SearchField({
  value,
  onChange,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile.board');
  const board = useTranslations('mapBoard');
  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        paddingLeft: 14,
        paddingRight: value ? 0 : 14,
        borderRadius: 24,
        backgroundColor: theme.color.card,
        boxShadow: theme.dark ? undefined : shadow,
      }}
    >
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChange}
        placeholder={board('search')}
        placeholderTextColor={theme.color.textSecondary}
        accessibilityLabel={t('search')}
        accessibilityRole="search"
        autoCorrect={false}
        returnKeyType="search"
        maxLength={100}
        maxFontSizeMultiplier={1.4}
        style={{
          flex: 1,
          minHeight: 48,
          paddingVertical: 0,
          fontFamily: theme.font.body,
          fontSize: 16,
          color: theme.color.text,
        }}
      />
      {value ? (
        <IconButton
          icon="close"
          variant="plain"
          label={t('clearSearch')}
          onPress={() => onChange('')}
        />
      ) : (
        <Icon name="search" size={20} color={theme.color.textSecondary} />
      )}
    </View>
  );
}

export function SearchResults({
  query,
  maxHeight,
  onRoute,
  onPick,
}: {
  query: string;
  maxHeight: number;
  /** Whether a place is a stop already: then a tap shows it. */
  onRoute: (key: string) => boolean;
  onPick: (place: FoundPlace) => void;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile');
  const board = useTranslations('mapBoard');
  const { state, places, retry } = usePlaces(query);
  if (state === 'idle') return null;
  const message = {
    searching: board('searching'),
    nothing: t('board.noResults'),
    offline: t('common.offline'),
    busy: board('searchBusy'),
    down: board('searchUnavailable'),
    found: null,
  }[state];
  const failed = state === 'offline' || state === 'busy' || state === 'down';
  return (
    <View
      style={{
        marginTop: 8,
        maxHeight,
        borderRadius: 20,
        backgroundColor: theme.color.card,
        boxShadow: theme.dark ? undefined : shadow,
        overflow: 'hidden',
      }}
    >
      {message ? (
        <View
          accessibilityLiveRegion="polite"
          style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: failed ? 4 : 14 }}
        >
          <Text variant="body" tone="secondary">
            {message}
          </Text>
        </View>
      ) : null}
      {failed ? <Button label={t('common.retry')} variant="ghost" onPress={retry} /> : null}
      {places.length > 0 ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingVertical: 6 }}
          accessibilityLabel={board('searchResults')}
        >
          {places.map((place) => {
            const there = onRoute(place.key);
            return (
              <PressableScale
                key={place.key}
                haptic="light"
                accessibilityRole="button"
                accessibilityLabel={
                  there
                    ? t('board.already', { place: place.name })
                    : [`${t('board.add')} ${place.name}`, place.region].filter(Boolean).join(', ')
                }
                onPress={() => onPick(place)}
                style={{
                  minHeight: 56,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 8,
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
                <Icon name={there ? 'check' : 'add'} size={20} color={theme.color.text} />
              </PressableScale>
            );
          })}
          <Text
            variant="caption"
            tone="secondary"
            style={{ paddingHorizontal: 16, paddingVertical: 8 }}
          >
            {board('searchAttribution')}
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}
