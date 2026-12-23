import { describe, expect, it } from 'vitest';
import { openAppLink } from './open-app';

const next = new URL('https://globetrot.example/app/trips?example=portugal');
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; moto g54) AppleWebKit/537.36 Chrome/143.0 Mobile';

describe('opening the app after confirming the email', () => {
  it('opens the app on Android, and the web page when the app is not installed', () => {
    expect(openAppLink(ANDROID, next)).toBe(
      'intent:///#Intent;scheme=globetrot;package=br.com.globetrot.app;' +
        'S.browser_fallback_url=https%3A%2F%2Fglobetrot.example%2Fapp%2Ftrips%3Fexample%3Dportugal;end',
    );
  });

  it('is not offered where the app does not exist', () => {
    for (const browser of [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)',
      null,
    ]) {
      expect(openAppLink(browser, next)).toBeNull();
    }
  });
});
