/**
 * Photos on a stop, like the web's `lib/upload.ts`: picked with the system photo picker (no permission needed on
 * Android), resized to at most `MAX_SIDE` pixels and re-encoded as JPEG on the device (which leaves the camera and
 * location data behind), then sent to `POST /v1/media` through the web origin with the session's bearer token. The
 * API checks the bytes again and strips any metadata left.
 */
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { API_ORIGIN } from './env';

export const MAX_SIDE = 2048;

export interface PickedPhoto {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
}

export type UploadError = 'unsupported' | 'tooMany' | 'failed';

/** Up to `limit` photos from the phone's gallery, or an empty list when the person closes the picker. */
export async function pickPhotos(limit: number): Promise<PickedPhoto[]> {
  if (limit <= 0) return [];
  const result = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    quality: 1,
    exif: false,
  });
  if (result.canceled) return [];
  return result.assets
    .slice(0, limit)
    .map((a) => ({ uri: a.uri, width: a.width, height: a.height }));
}

/** The size that fits `MAX_SIDE`, or null when the photo is already small enough. */
export function fitSize(width: number, height: number, maxSide = MAX_SIDE) {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest === 0) return null;
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** A smaller JPEG copy of the photo, without its metadata. */
async function prepare(photo: PickedPhoto): Promise<string | null> {
  try {
    const context = ImageManipulator.manipulate(photo.uri);
    const size = fitSize(photo.width, photo.height);
    if (size) context.resize(size);
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.86 });
    return saved.uri;
  } catch {
    return null;
  }
}

/** The answer of `POST /v1/media`, read into what the screen shows. */
export function readUpload(status: number, body: string): { id: string } | UploadError {
  if (status === 201) {
    try {
      const parsed = JSON.parse(body) as { id?: unknown };
      return typeof parsed.id === 'string' ? { id: parsed.id } : 'failed';
    } catch {
      return 'failed';
    }
  }
  if (status === 429) return 'tooMany';
  if (status === 413 || status === 422) return 'unsupported';
  return 'failed';
}

/** Resizes and uploads one photo. */
export async function uploadPhoto(
  photo: PickedPhoto,
  headers: Record<string, string>,
): Promise<{ id: string } | UploadError> {
  const uri = await prepare(photo);
  if (!uri) return 'unsupported';
  try {
    const result = await new File(uri).upload(`${API_ORIGIN}/v1/media`, {
      httpMethod: 'POST',
      headers: { ...headers, 'content-type': 'image/jpeg' },
      mimeType: 'image/jpeg',
    });
    return readUpload(result.status, result.body);
  } catch {
    return 'failed';
  }
}

/** Where an uploaded photo loads from (the same origin, with the bearer header). */
export const mediaUrl = (mediaId: string) => `${API_ORIGIN}/v1/media/${mediaId}`;
