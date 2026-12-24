import { vi } from 'vitest';
import { ChatBacklog } from '../core/rpc/ChatBacklog';
import { EventBus } from '../core/rpc/EventBus';
import type { ConnectionStatus, ServerClosed, ServerEvent } from '../core/rpc/RpcClient';

/**
 * A stand-in for src/app/connection.ts: an RpcClient-like socket whose status the test drives, a real EventBus on
 * top of it, and an api whose calls are vi.fn()s. Modules that wire themselves to the
 * connection at import time need a fresh one per test:
 *   vi.resetModules(); vi.doMock('../connection', () => createFakeConnection());
 * then import the module under test dynamically, and read the fake back with
 *   (await import('../connection')) as unknown as FakeConnection
 */
export function createFakeConnection() {
  let status: ConnectionStatus = 'idle';
  let url: string | null = null;
  const statusListeners = new Set<(status: ConnectionStatus) => void>();
  const eventListeners = new Set<(event: ServerEvent) => void>();
  const sessionListeners = new Set<(server: string | null) => void>();
  const lostListeners = new Set<(method: string, server: string | null) => void>();
  const elsewhereListeners = new Set<(server: string | null) => void>();
  const closedListeners = new Set<(closed: ServerClosed) => void>();

  const setStatus = (next: ConnectionStatus) => {
    status = next;
    statusListeners.forEach((listener) => listener(next));
  };

  const rpc = {
    getStatus: () => status,
    getUrl: () => url,
    connect: vi.fn(async (next: string) => {
      url = next;
      setStatus('open');
    }),
    disconnect: vi.fn(() => setStatus('closed')),
    onStatus: (listener: (status: ConnectionStatus) => void) => {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    onEvent: (listener: (event: ServerEvent) => void) => {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    onSessionStart: (listener: (server: string | null) => void) => {
      sessionListeners.add(listener);
      return () => sessionListeners.delete(listener);
    },
    onSessionLost: (listener: (method: string, server: string | null) => void) => {
      lostListeners.add(listener);
      return () => lostListeners.delete(listener);
    },
    onSignedInElsewhere: (listener: (server: string | null) => void) => {
      elsewhereListeners.add(listener);
      return () => elsewhereListeners.delete(listener);
    },
    onServerClosed: (listener: (closed: ServerClosed) => void) => {
      closedListeners.add(listener);
      return () => closedListeners.delete(listener);
    },
    /** test helpers */
    setStatus,
    loseSession: (method: string, server: string | null = null) => lostListeners.forEach((listener) => listener(method, server)),
    /** like the real client when the bridge closes the connection with 4001: listeners first, then closed */
    signInElsewhere: () => {
      elsewhereListeners.forEach((listener) => listener(null));
      setStatus('closed');
    },
    /** another sign-in took one gateway server over: a call there was turned away */
    signInElsewhereOn: (server: string) => elsewhereListeners.forEach((listener) => listener(server)),
    /** the gateway's GATEWAY_SERVER_CLOSED for one server */
    closeServer: (server: string, code = 1006) => closedListeners.forEach((listener) => listener({ server, code, reason: '' })),
    emit: (event: ServerEvent) => eventListeners.forEach((listener) => listener(event)),
  };

  const events = new EventBus(rpc);
  const chatBacklog = new ChatBacklog(events);

  // every api method is a mock; unknown ones resolve to undefined
  const calls: Record<string, ReturnType<typeof vi.fn>> = {
    connectUser: vi.fn(async () => true),
    sessionGetRestoreToken: vi.fn(async () => 'token-1'),
    authRememberLogin: vi.fn(async () => 'device-1'),
    authForgetLogin: vi.fn(async () => true),
    serverGetMainRoomId: vi.fn(async () => 'room-1'),
    disconnectSession: vi.fn(async () => undefined),
  };
  const api = new Proxy(calls, {
    get(target, name: string) {
      target[name] ??= vi.fn(async () => undefined);
      return target[name];
    },
  });

  // every server's api is the same mocks; apiOn records which server each call went to
  const apiOn = vi.fn<(server: string) => typeof api>(() => api);
  let defaultServer = '';
  const setDefaultServer = vi.fn((server: string) => {
    defaultServer = server;
  });

  return {
    rpc,
    events,
    chatBacklog,
    api: api as Record<string, ReturnType<typeof vi.fn>>,
    apiOn,
    setDefaultServer,
    defaultServer: () => defaultServer,
    DEFAULT_SERVER_URL: 'ws://default:8787',
  };
}

export type FakeConnection = ReturnType<typeof createFakeConnection>;
