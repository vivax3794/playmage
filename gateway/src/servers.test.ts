import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseServers } from './servers.js';

const beta = { id: 'beta', home: 'https://xmage.today/', host: 'beta.xmage.today', port: 17171 };

describe('parseServers', () => {
  test('reads the shipped list', () => {
    const servers = parseServers(JSON.parse(readFileSync(new URL('../servers.json', import.meta.url), 'utf8')));
    expect(servers.map((server) => [server.id, server.local])).toEqual([
      ['beta-local', true], ['beta', false], ['ymage', false],
    ]);
  });

  test('refuses what it cannot route', () => {
    expect(() => parseServers({})).toThrow('JSON array');
    expect(() => parseServers([{ ...beta, host: '' }])).toThrow('server 1 needs a "host"');
    expect(() => parseServers([{ ...beta, port: 70000 }])).toThrow('"port" from 1 to 65535');
    expect(() => parseServers([{ ...beta, id: 'Beta Server' }])).toThrow('may only use');
    expect(() => parseServers([beta, beta])).toThrow('listed twice');
  });
});
