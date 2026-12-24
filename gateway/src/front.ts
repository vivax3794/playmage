import { WebSocketServer } from 'ws';
import { ClientLink } from './link.js';
import { originAllowed } from './origin.js';
import type { Status } from './status.js';

export interface FrontOptions {
  host: string;
  port: number;
  /** The server for calls that neither name a server nor carry one of its ids. */
  primary: string;
  /** Exact page origins allowed; empty: pages from localhost (see `originAllowed`). */
  allowedOrigins?: ReadonlySet<string>;
}

/** The address clients connect to; each connection is a `ClientLink`. */
export class Front {
  private wss: WebSocketServer | undefined;

  constructor(private readonly status: Status, private readonly options: FrontOptions) {}

  start(): Promise<void> {
    const { host, port } = this.options;
    const allowed = this.options.allowedOrigins ?? new Set<string>();
    this.status.updateFront(() => ({ phase: 'working', detail: 'opening' }));
    return new Promise((resolve, reject) => {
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
      wss.on('connection', (client) => {
        this.status.updateFront((front) => ({ clients: front.clients + 1 }));
        client.on('close', () => this.status.updateFront((front) => ({ clients: front.clients - 1 })));
        new ClientLink(client, this.status, this.options.primary);
      });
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
}
