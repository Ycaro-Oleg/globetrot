/**
 * A stop's photos (at most `STOP_PHOTOS_MAX`): a row of thumbnails, each with a remove button, and "Add photos" from
 * the phone's gallery. Uploads go to `POST /v1/media`; the stop keeps the ids, through the board's undo and autosave.
 * The web's strings (`photos`).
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
import { Icon } from '../icon';
import { PressableScale } from '../pressable-scale';
import { useSnackbar } from '../snackbar';
import { Text } from '../text';

type Photo = { mediaId: string; alt: string };

export function StopPhotos({
  stopName,
  photos,
  onChange,
}: {
  stopName: string;
  photos: readonly Photo[];
  /** Edits the photos as they are when it runs: an upload ends long after it began. Absent for a viewer. */
  onChange?: ((change: (now: readonly Photo[]) => readonly Photo[]) => void) | undefined;
}) {
  const t = useTranslations('photos');
  const board = useTranslations('mobile.board');
  const { show } = useSnackbar();
  const tabs = useTranslations('mapBoard.card.tabs');
  const theme = useTheme();
  const { authHeaders } = useSession();
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<UploadError | null>(null);
  const left = STOP_PHOTOS_MAX - photos.length;

  const add = async () => {
    setError(null);
    // The system picker can fail to open; then there is simply nothing picked.
    const picked = await pickPhotos(left).catch(() => null);
    if (!picked) return setError('failed');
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
    if (added.length > 0) onChange?.((now) => [...now, ...added].slice(0, STOP_PHOTOS_MAX));
  };
  const remove = (photo: Photo, index: number) => {
    onChange?.((now) => now.filter((p) => p.mediaId !== photo.mediaId));
    show({
      message: board('photoRemoved'),
      action: {
        label: board('undo'),
        onPress: () => onChange?.((now) => [...now.slice(0, index), photo, ...now.slice(index)]),
      },
    });
  };
  if (!onChange && photos.length === 0) return null;

  return (
    <View style={{ gap: 8 }}>
      <Text variant="heading" accessibilityRole="header">
        {tabs('photos')}
      </Text>
      {photos.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {photos.map((photo, index) => (
            <View key={photo.mediaId} style={{ width: 112, height: 112 }}>
              <Image
                source={{ uri: mediaUrl(photo.mediaId), headers: authHeaders() }}
                accessibilityLabel={photo.alt || t('ofStop', { stop: stopName })}
                contentFit="cover"
                transition={150}
                style={{
                  width: 112,
                  height: 112,
                  borderRadius: 14,
                  backgroundColor: theme.color.primaryTint,
                }}
              />
              {onChange ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={t('remove', { n: index + 1 })}
                  onPress={() => remove(photo, index)}
                  containerStyle={{ position: 'absolute', top: 0, right: 0 }}
                  style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      backgroundColor: theme.color.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="close" size={16} strokeWidth={2.5} color={theme.color.onPrimary} />
                  </View>
                </PressableScale>
              ) : null}
            </View>
          ))}
        </ScrollView>
      ) : null}
      {onChange ? (
        <>
          {left > 0 ? (
            <Button
              icon="camera"
              label={uploading > 0 ? t('uploading', { count: uploading }) : t('add')}
              variant="secondary"
              busy={uploading > 0}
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
          <Text variant="caption" tone="secondary">
            {t('privacy')}
          </Text>
        </>
      ) : null}
    </View>
  );
}
