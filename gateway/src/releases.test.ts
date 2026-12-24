import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { Releases } from './release.js';

test('servers on one release share one unpacking', async () => {
  const cache = mkdtempSync(join(tmpdir(), 'gateway-'));
  mkdirSync(join(cache, 'releases', 'L', 'xmage', 'mage-server'), { recursive: true });
  const releases = new Releases(cache);
  const release = { build: 'B', label: 'L', url: 'https://example/mage-full_L.zip' };
  const first = releases.unpack(release, () => {});
  const second = releases.unpack(release, () => {});
  expect(second).toBe(first);
  expect((await first).dir).toBe(join(cache, 'releases', 'L', 'xmage'));
});
