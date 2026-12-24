import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { originAllowed } from './origin.js';
import type { Status } from './status.js';

export interface FrontOptions {
  host: string;
  port: number;
  /** The server every client connection goes to. */
  serverId: string;
  /** Exact page origins allowed; empty: pages from localhost (see `originAllowed`). */
  allowedOrigins?: ReadonlySet<string>;
}

/** JSON-RPC error for calls the gateway can't pass on yet. */
const STARTING = -32000;

/** Codes a server may send in a close frame; 1005, 1006 and 1015 only describe a close that had none. */
function sendable(code: number): boolean {
  return (code >= 1000 && code <= 1003) || (code >= 1007 && code <= 1014) || (code >= 3000 && code <= 4999);
}

/**
 * The address clients connect to. Each client connection gets its own connection to the server's proxy, opened with
 * its first message once the proxy is up, and the two pass messages through unchanged. Until then the gateway
 * answers itself: `ping` succeeds and every other call fails with "still starting". When the proxy side closes, the
 * client's connection closes with the same code (4001: signed in elsewhere; anything else makes the client sign in
 * again with its restore token).
 */
export class Front {
  private wss: WebSocketServer | undefined;

  constructor(private readonly status: Status, private readonly options: FrontOptions) {}

  start(): Promise<void> {
    const { host, port } = this.options;
    this.status.updateFront(() => ({ phase: 'working', detail: 'opening' }));
    return new Promise((resolve, reject) => {
      const allowed = this.options.allowedOrigins ?? new Set<string>();
      const wss = new WebSocketServer({
        host,
        port,
        verifyClient: ({ origin }: { origin?: string }) => {
          if (originAllowed(origin, allowed)) return true;
          this.status.line('gateway', `refused a connection from ${origin}`);
          return false;
        },
      });
      this.wss = wss;
      wss.once('listening', () => {
        this.status.updateFront(() => ({ phase: 'ready', detail: undefined }));
        resolve();
      });
      wss.once('error', (error) => {
        this.status.updateFront(() => ({ phase: 'failed', detail: error.message }));
        reject(error);
      });
      wss.on('connection', (client) => this.accept(client));
    });
  }

  /** The port it listens on, once started (the one the system picked for port 0). */
  port(): number | undefined {
    const address = this.wss?.address();
    return typeof address === 'object' && address ? address.port : undefined;
  }

  stop(): Promise<void> {
    const wss = this.wss;
    if (!wss) return Promise.resolve();
    for (const client of wss.clients) client.close(1001, 'gateway stopping');
    return new Promise((resolve) => wss.close(() => resolve()));
  }

  private accept(client: WebSocket): void {
    const { status } = this;
    const { serverId } = this.options;
    const countClients = (delta: number) => status.updateFront((front) => ({ clients: front.clients + delta }));
    const countConnections = (delta: number) =>
      status.update(serverId, (server) => ({ connections: server.connections + delta }));
    countClients(1);

    let upstream: WebSocket | undefined;
    const queued: string[] = [];

    const openUpstream = () => {
      const proxy = new WebSocket(`ws://127.0.0.1:${status.get(serverId).proxy.port}/`);
      upstream = proxy;
      let opened = false;
      proxy.on('open', () => {
        opened = true;
        countConnections(1);
        status.line(`${serverId} front`, 'a client connected');
        for (const text of queued.splice(0)) proxy.send(text);
      });
      proxy.on('message', (data, isBinary) => {
        if (client.readyState === WebSocket.OPEN) client.send(data, { binary: isBinary });
      });
      proxy.on('close', (code, reason) => {
        if (opened) {
          countConnections(-1);
          status.line(`${serverId} front`, `a client's connection closed (${code}${reason.length ? ` ${reason.toString()}` : ''})`);
        }
        if (client.readyState !== WebSocket.OPEN) return;
        if (sendable(code)) client.close(code, reason);
        else client.close(1012, 'proxy restarting');
      });
      proxy.on('error', (error) => status.line(`${serverId} front`, `proxy connection: ${error.message}`));
    };

    const answerLocally = (text: string) => {
      let request: { id?: unknown; method?: unknown };
      try {
        request = JSON.parse(text) as typeof request;
      } catch {
        return;
      }
      if (request.id === undefined || request.id === null) return;
      const { entry, proxy } = status.get(serverId);
      const reply = request.method === 'ping'
        ? { jsonrpc: '2.0', id: request.id, result: true }
        : {
            jsonrpc: '2.0',
            id: request.id,
            error: {
              code: STARTING,
              message: `${entry.host}:${entry.port} is still starting${proxy.detail ? ` (${proxy.detail})` : ''}. Try again in a moment.`,
            },
          };
      client.send(JSON.stringify(reply));
    };

    client.on('message', (data: RawData) => {
      const text = data.toString();
      if (upstream?.readyState === WebSocket.OPEN) {
        upstream.send(text);
      } else if (upstream?.readyState === WebSocket.CONNECTING) {
        queued.push(text);
      } else if (status.get(serverId).proxy.phase === 'ready') {
        queued.push(text);
        openUpstream();
      } else {
        answerLocally(text);
      }
    });
    client.on('close', () => {
      countClients(-1);
      if (upstream && upstream.readyState !== WebSocket.CLOSED) upstream.close(1000);
    });
    client.on('error', () => client.terminate());
  }
}
