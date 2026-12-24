import { WebSocket, type RawData } from 'ws';
import { Routes } from './routes.js';
import type { Status } from './status.js';

/** JSON-RPC errors the gateway answers itself. */
export const ERROR = { STARTING: -32000, SERVER_CLOSED: -32001, INVALID_PARAMS: -32602, PARSE: -32700 } as const;

/** Sent to the client when one server's connection closes while the client's stays open. */
export const SERVER_CLOSED = 'GATEWAY_SERVER_CLOSED';

interface Request {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
  server?: unknown;
}

interface Upstream {
  socket: WebSocket;
  opened: boolean;
  queue: string[];
  /** ids of calls sent there and not answered yet */
  pending: Set<string>;
}

/** Codes a server may send in a close frame; 1005, 1006 and 1015 only describe a close that had none. */
function sendable(code: number): boolean {
  return (code >= 1000 && code <= 1003) || (code >= 1007 && code <= 1014) || (code >= 3000 && code <= 4999);
}

/** Adds `"server": id` to a JSON object's text without parsing it again. */
function withServer(text: string, serverId: string): string {
  const body = text.trimStart();
  if (!body.startsWith('{')) return text;
  const rest = body.slice(1).trimStart();
  return `{"server":${JSON.stringify(serverId)}${rest.startsWith('}') ? '' : ','}${rest}`;
}

/**
 * One client connection and its connections to the servers' proxies, each opened with the first call for it.
 *
 * A call goes to the server named by its `server` member, else to the one owning a UUID among its parameters (see
 * `Routes`), else to the primary server. Replies and callbacks pass through with a `server` member added. Until a
 * server's proxy is up, the gateway answers its calls itself: `ping` succeeds, the rest fail with "still starting".
 *
 * A client that never names a server sees the gateway as the primary server alone: when that server's connection
 * closes, the client's closes with the same code (a dropped proxy as 1012). Once it names one, a server's connection
 * closing is a `GATEWAY_SERVER_CLOSED` callback instead, and its unanswered calls fail.
 */
export class ClientLink {
  private readonly upstreams = new Map<string, Upstream>();
  private readonly routes = new Routes();
  /** requests without an id, such as setCapabilities, which every server connection gets when it opens */
  private readonly notifications: string[] = [];
  private namesServers = false;

  constructor(
    private readonly client: WebSocket,
    private readonly status: Status,
    private readonly primary: string,
  ) {
    client.on('message', (data: RawData) => this.fromClient(data.toString()));
    client.on('close', () => {
      for (const upstream of this.upstreams.values()) {
        if (upstream.socket.readyState !== WebSocket.CLOSED) upstream.socket.close(1000);
      }
    });
    client.on('error', () => client.terminate());
  }

  private fromClient(text: string): void {
    let request: Request;
    try {
      request = JSON.parse(text) as Request;
    } catch {
      this.reply({ jsonrpc: '2.0', id: null, error: { code: ERROR.PARSE, message: 'Parse error' } });
      return;
    }
    const hasId = request.id !== undefined && request.id !== null;

    if (request.method === 'gatewayServers') {
      if (hasId) this.reply({ jsonrpc: '2.0', id: request.id, result: this.servers() });
      return;
    }

    let serverId: string | undefined;
    if (request.server !== undefined) {
      if (typeof request.server !== 'string' || !this.known(request.server)) {
        if (hasId) this.fail(request.id, ERROR.INVALID_PARAMS, `No server "${String(request.server)}"`);
        return;
      }
      serverId = request.server;
      this.namesServers = true;
      delete request.server;
      text = JSON.stringify(request);
    }

    if (!hasId) {
      if (serverId) {
        this.send(serverId, text, request);
      } else {
        this.notifications.push(text);
        for (const upstream of this.upstreams.values()) this.deliver(upstream, text);
      }
      return;
    }
    this.send(serverId ?? this.routes.serverOf(request.params) ?? this.primary, text, request);
  }

  private send(serverId: string, text: string, request: Request): void {
    let upstream = this.upstreams.get(serverId);
    if (!upstream) {
      if (this.status.get(serverId).proxy.phase !== 'ready') {
        this.answerStarting(serverId, request);
        return;
      }
      upstream = this.open(serverId);
    }
    if (request.id !== undefined && request.id !== null) upstream.pending.add(JSON.stringify(request.id));
    this.deliver(upstream, text);
  }

  private deliver(upstream: Upstream, text: string): void {
    if (upstream.opened) upstream.socket.send(text);
    else upstream.queue.push(text);
  }

  private open(serverId: string): Upstream {
    const { status } = this;
    const socket = new WebSocket(`ws://127.0.0.1:${status.get(serverId).proxy.port}/`);
    const upstream: Upstream = { socket, opened: false, queue: [...this.notifications], pending: new Set() };
    this.upstreams.set(serverId, upstream);
    socket.on('open', () => {
      upstream.opened = true;
      status.update(serverId, (server) => ({ connections: server.connections + 1 }));
      status.line(`${serverId} front`, 'a client connected');
      for (const text of upstream.queue.splice(0)) socket.send(text);
    });
    socket.on('message', (data) => this.fromServer(serverId, upstream, data.toString()));
    socket.on('close', (code, reason) => this.closed(serverId, upstream, code, reason.toString()));
    socket.on('error', (error) => status.line(`${serverId} front`, `proxy connection: ${error.message}`));
    return upstream;
  }

  private fromServer(serverId: string, upstream: Upstream, text: string): void {
    try {
      const message = JSON.parse(text) as { jsonrpc?: unknown; id?: unknown };
      this.routes.learn(message, serverId);
      if (message.jsonrpc === '2.0') upstream.pending.delete(JSON.stringify(message.id));
    } catch {
      // passed on as it came; the client reports what it can't read
    }
    if (this.client.readyState === WebSocket.OPEN) this.client.send(withServer(text, serverId));
  }

  private closed(serverId: string, upstream: Upstream, code: number, reason: string): void {
    if (this.upstreams.get(serverId) === upstream) this.upstreams.delete(serverId);
    if (upstream.opened) {
      this.status.update(serverId, (server) => ({ connections: server.connections - 1 }));
      this.status.line(`${serverId} front`, `a client's connection closed (${code}${reason ? ` ${reason}` : ''})`);
    }
    if (this.client.readyState !== WebSocket.OPEN) return;
    if (!this.namesServers && serverId === this.primary) {
      if (sendable(code)) this.client.close(code, reason);
      else this.client.close(1012, 'proxy restarting');
      return;
    }
    for (const id of upstream.pending) this.fail(JSON.parse(id), ERROR.SERVER_CLOSED, `${this.label(serverId)} closed the connection`, serverId);
    this.reply({ method: SERVER_CLOSED, server: serverId, data: { code, reason } });
  }

  private answerStarting(serverId: string, request: Request): void {
    if (request.id === undefined || request.id === null) return;
    if (request.method === 'ping') {
      this.reply({ jsonrpc: '2.0', id: request.id, result: true, server: serverId });
      return;
    }
    const { detail, phase } = this.status.get(serverId).proxy;
    const state = phase === 'failed' ? 'is unavailable' : 'is still starting';
    this.fail(request.id, ERROR.STARTING, `${this.label(serverId)} ${state}${detail ? ` (${detail})` : ''}. Try again in a moment.`, serverId);
  }

  private servers() {
    return this.status.servers().map((server) => ({
      id: server.entry.id,
      host: server.entry.host,
      port: server.entry.port,
      local: server.entry.local,
      release: server.releaseName ?? null,
      ready: server.proxy.phase === 'ready',
    }));
  }

  private known(serverId: string): boolean {
    return this.status.servers().some((server) => server.entry.id === serverId);
  }

  private label(serverId: string): string {
    const { entry } = this.status.get(serverId);
    return `${entry.host}:${entry.port}`;
  }

  private fail(id: unknown, code: number, message: string, serverId?: string): void {
    this.reply({ jsonrpc: '2.0', id, error: { code, message }, ...(serverId ? { server: serverId } : {}) });
  }

  private reply(message: object): void {
    if (this.client.readyState === WebSocket.OPEN) this.client.send(JSON.stringify(message));
  }
}
