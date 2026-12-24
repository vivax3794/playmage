import { spawn, type ChildProcess } from 'node:child_process';
import { eachLine } from './exec.js';

export interface ChildSpec {
  name: string;
  command: string;
  args: readonly string[];
  cwd: string;
  /** A line that says the process is up. */
  ready: RegExp;
  onLine: (line: string) => void;
  onState: (state: 'starting' | 'ready' | 'restarting', detail?: string) => void;
}

const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
/** A run this long counts as healthy, so the next crash restarts quickly again. */
const HEALTHY_MS = 60_000;

/** A long-running process, restarted with a growing delay whenever it exits, until `stop`. */
export class Supervised {
  private child: ChildProcess | null = null;
  private crashes = 0;
  private stopped = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly spec: ChildSpec) {}

  start(): void {
    const { spec } = this;
    spec.onState('starting');
    const started = Date.now();
    const child = spawn(spec.command, spec.args, { cwd: spec.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    this.child = child;
    const read = (line: string) => {
      spec.onLine(line);
      if (spec.ready.test(line)) spec.onState('ready');
    };
    eachLine(child.stdout, read);
    eachLine(child.stderr, read);
    child.on('error', (error) => spec.onLine(`${spec.name} could not start: ${error.message}`));
    child.on('exit', (code, signal) => {
      this.child = null;
      if (this.stopped) return;
      if (Date.now() - started > HEALTHY_MS) this.crashes = 0;
      const delay = BACKOFF_MS[Math.min(this.crashes, BACKOFF_MS.length - 1)];
      this.crashes++;
      spec.onState('restarting', `exited (${signal ?? code}), again in ${delay / 1000} s`);
      this.timer = setTimeout(() => this.start(), delay);
    });
  }

  /** Stops the process, resolving once it has exited (killed after 5 s). */
  stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    const child = this.child;
    if (!child) return Promise.resolve();
    return new Promise((resolve) => {
      const kill = setTimeout(() => child.kill('SIGKILL'), 5_000);
      child.once('exit', () => {
        clearTimeout(kill);
        resolve();
      });
      child.kill('SIGTERM');
    });
  }
}
