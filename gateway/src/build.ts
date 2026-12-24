import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { exec } from './exec.js';
import type { UnpackedRelease } from './release.js';

export interface BuildPaths {
  /** The proxy's Maven project. */
  proxyDir: string;
  cache: string;
}

/** The proxy jar built for one release, cached as `cache/proxies/<label>.jar`. */
export function proxyJar(paths: BuildPaths, label: string): string {
  return join(paths.cache, 'proxies', `${label}.jar`);
}

/**
 * Builds the proxy against a release's jars, unless the cached jar is newer than every proxy source. Builds run one
 * at a time (they share the proxy's target/), and servers on the same release share one build.
 */
export class ProxyBuilds {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly builds = new Map<string, Promise<string>>();

  constructor(private readonly paths: BuildPaths) {}

  jarFor(release: UnpackedRelease, onLine: (line: string) => void): Promise<string> {
    let build = this.builds.get(release.label);
    if (!build) {
      build = this.queue.then(() => this.build(release, onLine));
      this.queue = build.catch(() => undefined);
      this.builds.set(release.label, build);
      build.catch(() => this.builds.delete(release.label));
    }
    return build;
  }

  private async build(release: UnpackedRelease, onLine: (line: string) => void): Promise<string> {
    const { proxyDir, cache } = this.paths;
    const jar = proxyJar(this.paths, release.label);
    if (existsSync(jar) && (await stat(jar)).mtimeMs > (await newestSource(proxyDir))) return jar;

    const repo = join(cache, 'repo');
    if (!existsSync(join(repo, 'org', 'mage', 'release', 'xmage', release.label))) {
      onLine(`making a Maven repository of ${release.label}'s jars`);
      await exec('bash', [join(proxyDir, 'scripts', 'xmage-repo.sh'), release.dir, release.label, repo], { onLine });
    }
    onLine(`building the proxy for ${release.label}`);
    await exec('mvn', [
      '-B', '-q', 'package', '-DskipTests', `-Dxmage.build=${release.label}`, `-Dxmage.repo=file://${repo}`,
    ], { cwd: proxyDir, onLine });
    await mkdir(join(cache, 'proxies'), { recursive: true });
    await copyFile(join(proxyDir, 'target', `mage-proxy-${release.label}.jar`), jar);
    return jar;
  }
}

async function newestSource(proxyDir: string): Promise<number> {
  let newest = (await stat(join(proxyDir, 'pom.xml'))).mtimeMs;
  for (const entry of await readdir(join(proxyDir, 'src', 'main'), { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) newest = Math.max(newest, (await stat(join(entry.parentPath, entry.name))).mtimeMs);
  }
  return newest;
}
