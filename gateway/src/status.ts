import { EventEmitter } from 'node:events';
import type { ServerEntry } from './servers.js';

export type Phase = 'waiting' | 'working' | 'ready' | 'failed';

export interface Stage {
  phase: Phase;
  detail?: string;
}

export interface ServerStatus {
  entry: ServerEntry;
  /** The build the server's release names, such as `1.4.63-dev_2026-11-17_18-06`. */
  releaseName?: string;
  release: Stage;
  build: Stage;
  /** Only for a local test server. */
  server?: Stage;
  proxy: Stage & { port: number };
}

export interface LogLine {
  at: number;
  source: string;
  text: string;
}

const LOG_LINES = 200;

/** Everything the status screen and the log show, changed only through its methods. */
export class Status extends EventEmitter<{ change: []; line: [LogLine] }> {
  private snapshot: readonly ServerStatus[];
  private lines: readonly LogLine[] = [];

  constructor(servers: readonly ServerEntry[], firstProxyPort: number) {
    super();
    this.snapshot = servers.map((entry, index) => ({
      entry,
      release: { phase: 'waiting' },
      build: { phase: 'waiting' },
      server: entry.local ? { phase: 'waiting' } : undefined,
      proxy: { phase: 'waiting', port: firstProxyPort + index },
    }));
  }

  servers(): readonly ServerStatus[] {
    return this.snapshot;
  }

  log(): readonly LogLine[] {
    return this.lines;
  }

  get(id: string): ServerStatus {
    const found = this.snapshot.find((status) => status.entry.id === id);
    if (!found) throw new Error(`no server ${id}`);
    return found;
  }

  update(id: string, change: (status: ServerStatus) => Partial<ServerStatus>): void {
    this.snapshot = this.snapshot.map((status) => (status.entry.id === id ? { ...status, ...change(status) } : status));
    this.emit('change');
  }

  line(source: string, text: string): void {
    const line = { at: Date.now(), source, text };
    this.lines = [...this.lines.slice(-(LOG_LINES - 1)), line];
    this.emit('line', line);
    this.emit('change');
  }
}
