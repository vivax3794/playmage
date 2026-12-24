import { describe, expect, test } from 'vitest';
import { proxy } from './java.js';

describe('proxy', () => {
  test('runs the built jar on the release classes against its server', () => {
    const command = proxy(
      { jar: '/c/proxies/L.jar', releaseDir: '/r', runDir: '/c/run/beta', host: 'beta.xmage.today', port: 17171, wsPort: 8789 },
      ['/r/mage-server/plugins/mage-deck-constructed.jar'],
    );
    expect(command.cwd).toBe('/c/run/beta');
    const at = (flag: string) => command.args[command.args.indexOf(flag) + 1];
    expect(at('-cp')).toBe('/c/proxies/L.jar:/r/mage-client/lib/*:/r/mage-server/plugins/mage-deck-constructed.jar');
    expect(at('--host')).toBe('beta.xmage.today');
    expect(at('--port')).toBe('17171');
    expect(at('--wsPort')).toBe('8789');
    expect(at('--serverConfig')).toBe('/r/mage-server/config/config.xml');
    expect(command.args.indexOf('org.mage.proxy.Main')).toBeGreaterThan(command.args.indexOf('-cp'));
  });
});
