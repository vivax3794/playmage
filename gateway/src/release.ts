import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { exec } from './exec.js';

export interface Release {
  /** Names the build, not the XMage version: forks keep XMage's version while their code differs. */
  build: string;
  /**
   * `<launcher host>_<build>`: names the release's folders, Maven repository version and proxy jar. Two launchers
   * may publish builds under the same name.
   */
  label: string;
  url: string;
}

/** An unpacked release: a folder with `mage-client/` and `mage-server/`. */
export interface UnpackedRelease extends Release {
  dir: string;
}

/** Reads a launcher home's config.json for the full release zip it currently points at. */
export async function releaseOf(home: string): Promise<Release> {
  const configUrl = new URL('config.json', home.endsWith('/') ? home : `${home}/`);
  const response = await fetch(configUrl);
  if (!response.ok) throw new Error(`${configUrl}: HTTP ${response.status}`);
  return releaseFromConfig(await response.json(), String(configUrl));
}

/**
 * XMage's zips carry the build in their name (`mage-full_1.4.63-dev_2026-11-17_18-06.zip`). Forks that publish a plain
 * `mage-full.zip` as a GitHub release asset, such as ymage, name the build in `XMage.version` instead.
 */
export function releaseFromConfig(config: unknown, source: string): Release {
  const xmage = (config as { XMage?: { full?: unknown; version?: unknown } } | null)?.XMage;
  const full = xmage?.full;
  if (typeof full !== 'string') throw new Error(`${source} names no full release zip (XMage.full)`);
  const zipName = new URL(full).pathname.split('/').pop() ?? '';
  const named = zipName.match(/^mage-full_(.+)\.zip$/)?.[1];
  const build = named ?? (typeof xmage?.version === 'string' ? xmage.version : '');
  if (!/^[\w.-]+$/.test(build)) throw new Error(`${source}: can't name a build after "${zipName}"`);
  return { build, label: `${new URL(source).hostname}_${build}`, url: full };
}

/** Unpacks each release once, however many servers run it, and tells every one of them how it is going. */
export class Releases {
  private readonly unpacking = new Map<string, { done: Promise<UnpackedRelease>; listeners: Set<(detail: string) => void> }>();

  constructor(private readonly cache: string) {}

  unpack(release: Release, onProgress: (detail: string) => void): Promise<UnpackedRelease> {
    let job = this.unpacking.get(release.label);
    if (!job) {
      const listeners = new Set<(detail: string) => void>();
      const done = unpackRelease(release, this.cache, (detail) => listeners.forEach((listener) => listener(detail)));
      job = { done, listeners };
      this.unpacking.set(release.label, job);
      done.catch(() => this.unpacking.delete(release.label));
    }
    job.listeners.add(onProgress);
    return job.done;
  }
}

/** Downloads and unpacks a release into `cache/releases/<label>/`, unless it is there already. */
export async function unpackRelease(
  release: Release,
  cache: string,
  onProgress: (detail: string) => void,
): Promise<UnpackedRelease> {
  const unpacked = join(cache, 'releases', release.label);
  // the zip holds one folder, xmage/
  const dir = join(unpacked, 'xmage');
  if (existsSync(join(dir, 'mage-server'))) return { ...release, dir };

  const zip = join(cache, 'downloads', `mage-full_${release.label}.zip`);
  if (!existsSync(zip)) await download(release.url, zip, onProgress);
  onProgress('unpacking');
  const unpacking = `${unpacked}.part`;
  await rm(unpacking, { recursive: true, force: true });
  await mkdir(unpacking, { recursive: true });
  // status 1 is a warning: a few sample deck names don't match their zip entries
  await exec('unzip', ['-qq', zip, '-d', unpacking], { ok: [0, 1] });
  await rm(unpacked, { recursive: true, force: true });
  await rename(unpacking, unpacked);
  if (!existsSync(join(dir, 'mage-server'))) throw new Error(`${zip} has no xmage/mage-server`);
  return { ...release, dir };
}

async function download(url: string, file: string, onProgress: (detail: string) => void): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  let received = 0;
  let shown = -1;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      const mb = Math.floor(received / 1_000_000);
      if (mb !== shown) {
        shown = mb;
        onProgress(total ? `downloading ${Math.floor((received / total) * 100)}%` : `downloading ${mb} MB`);
      }
      done(null, chunk);
    },
  });
  const partial = `${file}.part`;
  await pipeline(Readable.fromWeb(response.body), count, createWriteStream(partial));
  await rename(partial, file);
}
