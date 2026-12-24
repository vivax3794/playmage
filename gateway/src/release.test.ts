import { describe, expect, test } from 'vitest';
import { releaseFromConfig } from './release.js';

describe('releaseFromConfig', () => {
  test('names the build after the full zip, and the label after the launcher too', () => {
    const config = { XMage: { full: 'https://beta.xmage.today/files/mage-full_1.4.63-dev_2026-11-17_18-06.zip' } };
    expect(releaseFromConfig(config, 'https://xmage.today/config.json')).toEqual({
      build: '1.4.63-dev_2026-11-17_18-06',
      label: 'xmage.today_1.4.63-dev_2026-11-17_18-06',
      url: config.XMage.full,
    });
  });

  test("names a plain mage-full.zip's build after the config's version", () => {
    const full = 'https://github.com/ymage-project/mage/releases/download/20261222T233602/mage-full.zip';
    const source = 'https://ymage-project.github.io/config.json';
    expect(releaseFromConfig({ XMage: { version: '20261222T233602', full } }, source)).toEqual({
      build: '20261222T233602',
      label: 'ymage-project.github.io_20261222T233602',
      url: full,
    });
    expect(() => releaseFromConfig({ XMage: { full } }, source)).toThrow("can't name a build");
  });

  test('refuses a config without a full zip', () => {
    expect(() => releaseFromConfig({ XMage: {} }, 'https://example/config.json')).toThrow('names no full release zip');
    expect(() => releaseFromConfig(null, 'https://example/config.json')).toThrow('names no full release zip');
  });
});
