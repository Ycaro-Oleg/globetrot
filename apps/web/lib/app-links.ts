/**
 * Android App Links (docs/engineering/mobile.md#links-that-open-the-app): the site says which app may open its links,
 * by package and by the SHA-256 fingerprint of the certificate that signs it. Fingerprints are public.
 */
export const ANDROID_PACKAGE = 'br.com.globetrot.app';

/** 32 bytes in hex, as Play Console and keytool print them. */
const FINGERPRINT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** `ANDROID_APP_FINGERPRINTS`, comma-separated; anything that is not a fingerprint is left out. */
export function androidFingerprints(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string[] {
  const values = (env.ANDROID_APP_FINGERPRINTS ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => FINGERPRINT.test(value));
  return [...new Set(values)];
}

/** The body of `/.well-known/assetlinks.json`: an empty list, which is valid, until there is a fingerprint. */
export function assetLinks(fingerprints: readonly string[] = androidFingerprints()) {
  if (fingerprints.length === 0) return [];
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
