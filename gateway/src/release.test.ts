import { describe, expect, test } from 'vitest';
import { releaseFromConfig } from './release.js';

describe('releaseFromConfig', () => {
  test('names the build after the full zip', () => {
    const config = { XMage: { full: 'https://beta.xmage.today/files/mage-full_1.4.63-dev_2026-11-17_18-06.zip' } };
    expect(releaseFromConfig(config, 'home')).toEqual({
      label: '1.4.63-dev_2026-11-17_18-06',
      url: config.XMage.full,
    });
  });

  test('refuses a config without a full zip', () => {
    expect(() => releaseFromConfig({ XMage: {} }, 'https://example/config.json')).toThrow('names no full release zip');
    expect(() => releaseFromConfig(null, 'x')).toThrow('names no full release zip');
  });
});
