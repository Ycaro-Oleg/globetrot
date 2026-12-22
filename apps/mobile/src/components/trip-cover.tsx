/**
 * The trip's cover (ADR-0038): a photo of where it goes with the photographer's credit, the trip's name and when it
 * is. The name opens the way to the other trips. While the photo is on its way its room is tinted; without one the
 * cover stays calm, never broken.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { Icon } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';

export interface CoverPhoto {
  readonly url: string;
  readonly alt: string;
  readonly color: string | null;
  readonly credit: string | null;
  readonly source: 'pexels' | 'wikimedia';
  readonly pageUrl: string;
  readonly license: string | null;
}

/** Pexels resizes on its side: a phone does not need the desktop's photo. */
export const phoneSized = (photo: Pick<CoverPhoto, 'url' | 'source'>) =>
  photo.source === 'pexels' ? photo.url.replace(/([?&]w=)\d+/, (_, w) => `${w}1080`) : photo.url;

const WHITE = '#FFFFFF';
/** Dark enough under white text on any photo (5.7:1 over pure white). */
const SHADE = 'rgba(0, 0, 0, 0.6)';

export function TripCover({
  title,
  when,
  detail,
  photo,
  compact,
  onOpenTrips,
  action,
}: {
  title: string;
  /** The line that matters: days to go, or the day of the trip. */
  when: string;
  detail?: string | null;
  photo: CoverPhoto | null;
  /** A lower cover, for when the day itself comes first. */
  compact?: boolean;
  onOpenTrips: () => void;
  /** A floating button at the top corner. */
  action?: ReactNode;
}) {
  const t = useTranslations('workspace');
  const th = useTranslations('mobile.home');
  const theme = useTheme();
  const ink = photo ? { color: WHITE } : undefined;
  const name = photo?.credit ?? t('photoUnknownAuthor');
  const credit = !photo
    ? null
    : photo.source === 'pexels'
      ? t('photoCreditPexels', { name })
      : t('photoCreditWikimedia', { name, license: photo.license ?? t('photoFreeLicense') });
  return (
    <View
      style={{
        minHeight: compact ? 136 : 204,
        borderRadius: theme.radius.card,
        overflow: 'hidden',
        justifyContent: 'space-between',
        backgroundColor: photo?.color ?? theme.color.primaryTint,
      }}
    >
      {photo ? (
        <Image
          source={{ uri: phoneSized(photo) }}
          accessibilityLabel={photo.alt}
          contentFit="cover"
          transition={220}
          style={{ position: 'absolute', inset: 0 }}
        />
      ) : (
        <View style={{ position: 'absolute', right: -18, top: -14, opacity: 0.55 }}>
          <Icon name="map" size={150} strokeWidth={0.8} color={theme.color.outline} />
        </View>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'flex-end',
          gap: 8,
          padding: 8,
          minHeight: 56,
        }}
      >
        {photo && credit ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={credit}
            onPress={() => void Linking.openURL(photo.pageUrl).catch(() => undefined)}
            style={{ flex: 1, minHeight: 48, alignItems: 'flex-start' }}
          >
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: 99,
                backgroundColor: SHADE,
              }}
            >
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.4}
                style={{ fontSize: 11, lineHeight: 16, color: WHITE }}
              >
                {credit}
              </Text>
            </View>
          </Pressable>
        ) : null}
        {action}
      </View>
      <View>
        {photo ? (
          <LinearGradient colors={['rgba(0, 0, 0, 0)', SHADE]} style={{ height: 40 }} />
        ) : null}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={[title, when, detail].filter(Boolean).join(', ')}
          accessibilityHint={th('otherTrips')}
          onPress={onOpenTrips}
          containerStyle={photo ? { backgroundColor: SHADE } : undefined}
          style={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 14, gap: 2 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="display" numberOfLines={2} style={[{ flexShrink: 1 }, ink]}>
              {title}
            </Text>
            <Icon name="expand" size={24} color={photo ? WHITE : theme.color.text} />
          </View>
          <Text variant="bodyStrong" style={ink}>
            {when}
          </Text>
          {detail ? (
            <Text variant="caption" tone="secondary" style={ink}>
              {detail}
            </Text>
          ) : null}
        </PressableScale>
      </View>
    </View>
  );
}
