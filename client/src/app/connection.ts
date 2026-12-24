import { createApi } from '../protocol/generated/api';
import { RpcClient } from '../core/rpc/RpcClient';
import { EventBus } from '../core/rpc/EventBus';
import { ChatBacklog } from '../core/rpc/ChatBacklog';

/** One connection to the gateway (or a server) for the whole app; game states come as patches. */
export const rpc = new RpcClient({ stateDiffs: true });
export const events = new EventBus(rpc);
export const chatBacklog = new ChatBacklog(events);

export type Api = ReturnType<typeof createApi>;

/** Where a call that names no game, table, chat or room goes: a signed-in gateway server, or '' for none. */
let defaultServer = '';

export function setDefaultServer(server: string): void {
  defaultServer = server;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a call's parameters carry a server's id, which the gateway sends on to the server that made it. */
export function carriesId(value: unknown): boolean {
  if (typeof value === 'string') return UUID.test(value);
  if (Array.isArray(value)) return value.some(carriesId);
  if (value && typeof value === 'object') return Object.values(value).some(carriesId);
  return false;
}

/**
 * The API on whichever server a call belongs to: the gateway routes a call about a game, table, chat or room to the
 * server it came from, and anything else goes to the default server.
 */
export const api: Api = createApi({
  call: (method, ...params) => (!defaultServer || carriesId(params) ? rpc.call(method, ...params) : rpc.callOn(defaultServer, method, ...params)),
});

const apis = new Map<string, Api>();

/** The API on one of the gateway's servers by its id (`gatewayServers`), or on the address itself for ''. */
export function apiOn(server: string): Api {
  let found = apis.get(server);
  if (!found) {
    found = createApi(server ? { call: (method, ...params) => rpc.callOn(server, method, ...params) } : rpc);
    apis.set(server, found);
  }
  return found;
}

export interface ServerUrlEnv {
  configured?: string;
  sameOriginWs?: string;
  location?: Pick<Location, 'protocol' | 'host' | 'hostname'>;
}

export function resolveDefaultServerUrl({ configured, sameOriginWs, location }: ServerUrlEnv): string {
  const trimmed = configured?.trim();
  if (trimmed) return trimmed;
  if (!location?.hostname) return 'ws://localhost:8787';
  // served over HTTPS (behind a proxy), or built for the Docker web image whose Caddy always routes /ws on the same
  // origin even over plain HTTP (TLS_MODE=external on a LAN or Tailscale)
  if (location.protocol === 'https:') return `wss://${location.host}/ws`;
  if (sameOriginWs === 'true' && location.protocol === 'http:') return `ws://${location.host}/ws`;
  return `ws://${location.hostname}:8787`;
}

export const DEFAULT_SERVER_URL = resolveDefaultServerUrl({
  configured: import.meta.env.VITE_MAGE_SERVER_URL as string | undefined,
  sameOriginWs: import.meta.env.VITE_SAME_ORIGIN_WS as string | undefined,
  location: typeof window === 'undefined' ? undefined : window.location,
});
