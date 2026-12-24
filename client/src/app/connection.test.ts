import { afterEach, describe, expect, it, test, vi } from 'vitest';
import { api, carriesId, resolveDefaultServerUrl, rpc, setDefaultServer } from './connection';

describe('resolveDefaultServerUrl', () => {
  it('prefers an explicit VITE_MAGE_SERVER_URL over everything else', () => {
    expect(resolveDefaultServerUrl({
      configured: '  wss://custom.example/ws  ',
      sameOriginWs: 'true',
      location: { protocol: 'http:', host: 'playmat.local:8088', hostname: 'playmat.local' },
    })).toBe('wss://custom.example/ws');
  });

  it('uses same-origin wss://.../ws on HTTPS', () => {
    expect(resolveDefaultServerUrl({
      location: { protocol: 'https:', host: 'play.example.com', hostname: 'play.example.com' },
    })).toBe('wss://play.example.com/ws');
    expect(resolveDefaultServerUrl({
      location: { protocol: 'https:', host: 'play.example.com:8443', hostname: 'play.example.com' },
    })).toBe('wss://play.example.com:8443/ws');
  });

  it('uses same-origin ws://.../ws on plain HTTP when built for the Docker web image', () => {
    expect(resolveDefaultServerUrl({
      sameOriginWs: 'true',
      location: { protocol: 'http:', host: 'servername.local:8088', hostname: 'servername.local' },
    })).toBe('ws://servername.local:8088/ws');
    expect(resolveDefaultServerUrl({
      sameOriginWs: 'true',
      location: { protocol: 'http:', host: '100.64.0.10', hostname: '100.64.0.10' },
    })).toBe('ws://100.64.0.10/ws');
  });

  it('falls back to the proxy at ws://<hostname>:8787 on plain HTTP for non-Docker local/LAN builds', () => {
    expect(resolveDefaultServerUrl({
      location: { protocol: 'http:', host: '192.168.1.50:5173', hostname: '192.168.1.50' },
    })).toBe('ws://192.168.1.50:8787');
    expect(resolveDefaultServerUrl({
      sameOriginWs: 'false',
      location: { protocol: 'http:', host: 'localhost:5173', hostname: 'localhost' },
    })).toBe('ws://localhost:8787');
  });

  it('falls back to ws://localhost:8787 when window.location is absent or has no hostname', () => {
    expect(resolveDefaultServerUrl({})).toBe('ws://localhost:8787');
    expect(resolveDefaultServerUrl({
      sameOriginWs: 'true',
      location: { protocol: 'file:', host: '', hostname: '' },
    })).toBe('ws://localhost:8787');
  });
});

const TABLE = '5f0c6a8e-2b1d-4c3e-9f7a-1d2e3f4a5b6c';

describe('carriesId', () => {
  test('finds a UUID anywhere in the parameters', () => {
    expect(carriesId([TABLE])).toBe(true);
    expect(carriesId(['me', { deck: { tableId: TABLE.toUpperCase() } }])).toBe(true);
    expect(carriesId(['me', 'not-an-id', 3, null])).toBe(false);
  });
});

describe('api', () => {
  afterEach(() => {
    setDefaultServer('');
    vi.restoreAllMocks();
  });

  test("leaves a call about a server's own id for the gateway to route, and sends the rest to the default server", async () => {
    const call = vi.spyOn(rpc, 'call').mockResolvedValue(true);
    const callOn = vi.spyOn(rpc, 'callOn').mockResolvedValue({});
    setDefaultServer('beta');

    await api.matchStart(TABLE, TABLE);
    await api.getServerState();

    expect(call).toHaveBeenCalledWith('matchStart', expect.anything(), TABLE, TABLE);
    expect(callOn).toHaveBeenCalledWith('beta', 'getServerState');
  });

  test('sends everything plainly without a default server', async () => {
    const call = vi.spyOn(rpc, 'call').mockResolvedValue({});
    await api.getServerState();
    expect(call).toHaveBeenCalledWith('getServerState');
  });
});
