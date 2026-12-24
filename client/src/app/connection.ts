import { createApi } from '../protocol/generated/api';
import { RpcClient } from '../core/rpc/RpcClient';
import { EventBus } from '../core/rpc/EventBus';
import { ChatBacklog } from '../core/rpc/ChatBacklog';

/** One connection to the gateway (or a server) for the whole app; game states come as patches. */
export const rpc = new RpcClient({ stateDiffs: true });
export const events = new EventBus(rpc);
export const chatBacklog = new ChatBacklog(events);

export type Api = ReturnType<typeof createApi>;

/** The gateway server the app plays on; '' when the address is a server itself, or nothing is picked yet. */
let playingOn = '';

export function setPlayingOn(server: string): void {
  playingOn = server;
}

/** The API on the server the app plays on. */
export const api: Api = createApi({
  call: (method, ...params) => (playingOn ? rpc.callOn(playingOn, method, ...params) : rpc.call(method, ...params)),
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
