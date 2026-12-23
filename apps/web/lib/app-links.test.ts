import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../app/.well-known/assetlinks.json/route';
import { androidFingerprints } from './app-links';

const PLAY = Array.from({ length: 32 }, () => 'AB').join(':');
const UPLOAD = Array.from({ length: 32 }, () => '0F').join(':');

afterEach(() => vi.unstubAllEnvs());

describe('Android App Links', () => {
  it('answers an empty list until a fingerprint is set', async () => {
    vi.stubEnv('ANDROID_APP_FINGERPRINTS', '');
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual([]);
  });

  it('names the app and every certificate that signs it', async () => {
    vi.stubEnv('ANDROID_APP_FINGERPRINTS', `${PLAY}, ${UPLOAD.toLowerCase()}`);
    expect(await GET().json()).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'br.com.globetrot.app',
          sha256_cert_fingerprints: [PLAY, UPLOAD],
        },
      },
    ]);
  });

  it('leaves out what is not a SHA-256 fingerprint, and repeats', () => {
    const sha1 = Array.from({ length: 20 }, () => 'AB').join(':');
    expect(
      androidFingerprints({ ANDROID_APP_FINGERPRINTS: `${sha1},nope,,${PLAY},${PLAY}` }),
    ).toEqual([PLAY]);
  });
});
