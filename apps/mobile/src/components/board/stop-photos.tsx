/**
 * The stop card's photos (at most `STOP_PHOTOS_MAX`): a row of thumbnails, each with a remove button, and "Add
 * photos" from the phone's gallery. Uploads go to `POST /v1/media`; the stop keeps the ids, through the board's
 * undo and autosave. The web's strings (`photos`).
 */
import { STOP_PHOTOS_MAX } from '@globetrot/domain';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslations } from 'use-intl';
import { mediaUrl, pickPhotos, uploadPhoto, type UploadError } from '../../lib/photos';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { Button } from '../button';
import { PressableScale } from '../pressable-scale';
import { Text } from '../text';

type Photo = { mediaId: string; alt: string };

export function StopPhotos({
  stopName,
  photos,
  onChange,
}: {
  stopName: string;
  photos: readonly Photo[];
  onChange: (next: Photo[]) => void;
}) {
  const t = useTranslations('photos');
  const tabs = useTranslations('mapBoard.card.tabs');
  const theme = useTheme();
  const { authHeaders } = useSession();
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<UploadError | null>(null);
  const left = STOP_PHOTOS_MAX - photos.length;

  const add = async () => {
    setError(null);
    const picked = await pickPhotos(left);
    if (picked.length === 0) return;
    setUploading(picked.length);
    const added: Photo[] = [];
    for (const photo of picked) {
      const result = await uploadPhoto(photo, authHeaders());
      if (typeof result === 'string') {
        setError(result);
        break;
      }
      added.push({ mediaId: result.id, alt: '' });
    }
    setUploading(0);
    if (added.length > 0) onChange([...photos, ...added]);
  };

  return (
    <View style={{ gap: 8 }}>
      <Text variant="label" tone="secondary">
        {tabs('photos')}
      </Text>
      {photos.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {photos.map((photo, index) => (
            <View key={photo.mediaId} style={{ width: 96, height: 96 }}>
              <Image
                source={{ uri: mediaUrl(photo.mediaId), headers: authHeaders() }}
                accessibilityLabel={photo.alt || t('ofStop', { stop: stopName })}
                contentFit="cover"
                transition={150}
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 12,
                  backgroundColor: theme.color.card,
                }}
              />
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t('remove', { n: index + 1 })}
                onPress={() => onChange(photos.filter((p) => p.mediaId !== photo.mediaId))}
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  width: 44,
                  height: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    backgroundColor: theme.color.text,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text variant="caption" tone="onPrimary">
                    ✕
                  </Text>
                </View>
              </PressableScale>
            </View>
          ))}
        </ScrollView>
      ) : null}
      {left > 0 ? (
        <Button
          label={uploading > 0 ? t('uploading', { count: uploading }) : t('add')}
          variant="secondary"
          busy={uploading > 0}
          disabled={uploading > 0}
          onPress={() => void add()}
        />
      ) : (
        <Text variant="caption" tone="secondary">
          {t('full', { max: STOP_PHOTOS_MAX })}
        </Text>
      )}
      {error ? (
        <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
          {t(`errors.${error}`)}
        </Text>
      ) : null}
      <Text variant="caption" tone="tertiary">
        {t('privacy')}
      </Text>
    </View>
  );
}
