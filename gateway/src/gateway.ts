import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ProxyBuilds, type BuildPaths } from './build.js';
import { Supervised } from './child.js';
import { proxy, testServer } from './java.js';
import { releaseOf, Releases } from './release.js';
import type { Status } from './status.js';

/**
 * Brings every listed server up: its release, a proxy built for it, its local test server if it has one, then the
 * proxy itself. A server that fails stays failed with the reason shown; the others carry on.
 */
export class Gateway {
  private readonly builds: ProxyBuilds;
  private readonly releases: Releases;
  private readonly children: Supervised[] = [];
  private stopping = false;

  constructor(private readonly status: Status, private readonly paths: BuildPaths) {
    this.builds = new ProxyBuilds(paths);
    this.releases = new Releases(paths.cache);
  }

  start(): Promise<void> {
    return Promise.all(this.status.servers().map(({ entry }) => this.bringUp(entry.id))).then(() => undefined);
  }

  async stop(): Promise<void> {
    this.stopping = true;
    await Promise.all(this.children.map((child) => child.stop()));
  }

  private async bringUp(id: string): Promise<void> {
    const { status } = this;
    const { entry } = status.get(id);
    const log = (text: string) => status.line(id, text);
    let stage: 'release' | 'build' | 'server' | 'proxy' = 'release';
    try {
      status.update(id, () => ({ release: { phase: 'working', detail: 'checking' } }));
      const release = await this.releases.unpack(await releaseOf(entry.home),
        (detail) => status.update(id, () => ({ release: { phase: 'working', detail } })));
      status.update(id, () => ({ releaseName: release.build, release: { phase: 'ready' } }));

      stage = 'build';
      status.update(id, () => ({ build: { phase: 'working', detail: 'building' } }));
      const jar = await this.builds.jarFor(release, (line) => status.line(`${id} build`, line));
      status.update(id, () => ({ build: { phase: 'ready' } }));
      if (this.stopping) return;

      if (entry.local) {
        stage = 'server';
        const command = testServer(release.dir);
        await this.supervise(`${id} server`, command.args, command.cwd, /Started MAGE server/,
          (phase, detail) => status.update(id, () => ({ server: { phase, detail } })));
      }

      stage = 'proxy';
      const runDir = join(this.paths.cache, 'run', id);
      await mkdir(runDir, { recursive: true });
      const { port: wsPort } = status.get(id).proxy;
      const command = proxy({ jar, releaseDir: release.dir, runDir, host: entry.host, port: entry.port, wsPort });
      await this.supervise(`${id} proxy`, command.args, command.cwd, /web clients on ws:\/\//,
        (phase, detail) => status.update(id, (current) => ({ proxy: { ...current.proxy, phase, detail } })));
    } catch (error) {
      const detail = error instanceof Error ? error.message.split('\n')[0] : String(error);
      log(error instanceof Error ? error.message : String(error));
      status.update(id, (current) => ({ [stage]: { ...current[stage], phase: 'failed', detail } }));
    }
  }

  /** Starts a supervised java process, resolving once it first says it is up. */
  private supervise(
    name: string,
    args: readonly string[],
    cwd: string,
    ready: RegExp,
    show: (phase: 'working' | 'ready', detail?: string) => void,
  ): Promise<void> {
    return new Promise((resolve) => {
      const child = new Supervised({
        name, command: 'java', args, cwd, ready,
        onLine: (line) => this.status.line(name, line),
        onState: (state, detail) => {
          if (state === 'ready') {
            show('ready');
            resolve();
          } else {
            show('working', detail ?? state);
          }
        },
      });
      this.children.push(child);
      if (!this.stopping) child.start();
    });
  }
}
