import { describe, expect, it } from 'vitest';
import { deviceOf } from './phone-card';

describe('the steps that fit where the page is open', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15';
  it.each([
    [iphone, 5, false, 'iphone'],
    [iphone, 5, true, 'icon'],
    [`${iphone} Instagram 300.0`, 5, false, 'inApp'],
    [mac, 5, false, 'iphone'],
    [mac, 0, false, 'computer'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140.0 Mobile', 5, false, 'android'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0', 10, false, 'computer'],
  ])('%s, %i touches, icon %s: %s', (agent, touches, standalone, device) => {
    expect(deviceOf(agent, touches, standalone)).toBe(device);
  });
});
