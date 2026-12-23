#!/usr/bin/env node
// Runs one XMage release locally with a proxy built against it: what the gateway will do for each server it lists.
//
//   node scripts/dev.mjs [--home <launcher home>] [--release <dir> --label <label>] [--no-server] [--tests]
//                        [--ws-port 8787] [--server-port 17171]
//
// --home (default https://xmage.today/) reads the launcher's config.json there and downloads its full release zip;
// the build label is the zip's name (mage-full_<label>.zip). --release uses an unpacked release folder instead (one
// with mage-client/ and mage-server/), which needs a --label of its own.
// Everything goes into proxy/.xmage/: downloads/, releases/<label>/ (the unpacked zip), repo/ (scripts/xmage-repo.sh)
// and run/<label>/ (the proxy's working folder, where its card database is built on first start).
// Then the proxy is built for that label, the release's server starts in test mode (unless --no-server) and the proxy
// starts against it. Ctrl-C stops both.
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const proxyDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(proxyDir, '.xmage');

const options = { home: 'https://xmage.today/', server: true, tests: false, wsPort: '8787', serverPort: '17171' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const flag = argv[i];
  const value = () => {
    const next = argv[++i];
    if (next === undefined) fail(`${flag} needs a value`);
    return next;
  };
  if (flag === '--home') options.home = value();
  else if (flag === '--release') options.release = resolve(value());
  else if (flag === '--label') options.label = value();
  else if (flag === '--no-server') options.server = false;
  else if (flag === '--tests') options.tests = true;
  else if (flag === '--ws-port') options.wsPort = value();
  else if (flag === '--server-port') options.serverPort = value();
  else fail(`unknown option ${flag}`);
}

function fail(message) {
  console.error(`dev: ${message}`);
  process.exit(1);
}

function run(command, args, { cwd = proxyDir, ok = [0] } = {}) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (!ok.includes(result.status)) fail(`${command} ${args.join(' ')} failed`);
}

async function download(url, file) {
  if (existsSync(file)) return;
  console.log(`dev: downloading ${url}`);
  mkdirSync(dirname(file), { recursive: true });
  const response = await fetch(url);
  if (!response.ok || !response.body) fail(`${url}: HTTP ${response.status}`);
  const partial = `${file}.part`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  renameSync(partial, file);
}

async function releaseFromHome(home) {
  const configUrl = new URL('config.json', home.endsWith('/') ? home : `${home}/`);
  const response = await fetch(configUrl);
  if (!response.ok) fail(`${configUrl}: HTTP ${response.status}`);
  const config = await response.json();
  const full = config?.XMage?.full;
  if (!full) fail(`${configUrl} names no full release zip (XMage.full)`);
  const zipName = new URL(full).pathname.split('/').pop();
  const label = zipName.replace(/^mage-full_/, '').replace(/\.zip$/, '');
  // the zip holds one folder, xmage/
  const dir = join(cache, 'releases', label, 'xmage');
  if (!existsSync(join(dir, 'mage-server'))) {
    const zip = join(cache, 'downloads', zipName);
    await download(full, zip);
    console.log(`dev: unpacking ${zipName}`);
    const unpacked = join(cache, 'releases', label);
    const unpacking = `${unpacked}.part`;
    rmSync(unpacking, { recursive: true, force: true });
    mkdirSync(unpacking, { recursive: true });
    // status 1 is a warning: a few sample deck names don't match their zip entries
    run('unzip', ['-qq', zip, '-d', unpacking], { ok: [0, 1] });
    rmSync(unpacked, { recursive: true, force: true });
    renameSync(unpacking, unpacked);
    if (!existsSync(join(dir, 'mage-server'))) fail(`${zipName} has no xmage/mage-server`);
  }
  return { dir, label };
}

function onlyJar(dir, pattern) {
  const jar = readdirSync(dir).find((name) => pattern.test(name));
  if (!jar) fail(`no ${pattern} in ${dir}`);
  return join(dir, jar);
}

function start(name, command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = (stream, out) => {
    let rest = '';
    stream.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) out.write(`[${name}] ${line}\n`);
    });
  };
  prefix(child.stdout, process.stdout);
  prefix(child.stderr, process.stderr);
  child.on('exit', (code, signal) => {
    console.log(`dev: ${name} exited (${signal ?? code})`);
    stopAll();
  });
  children.push(child);
  return child;
}

const children = [];
let stopping = false;
function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);

let release;
if (options.release) {
  if (!options.label) fail('--release needs a --label');
  release = { dir: options.release, label: options.label };
} else {
  release = await releaseFromHome(options.home);
}
console.log(`dev: release ${release.label} in ${release.dir}`);

if (!existsSync(join(cache, 'repo', 'org', 'mage', 'release', 'xmage', release.label))) {
  run('bash', [join(proxyDir, 'scripts', 'xmage-repo.sh'), release.dir, release.label]);
}
run('mvn', ['-B', '-q', 'package', `-Dxmage.build=${release.label}`, ...(options.tests ? [] : ['-DskipTests'])]);

// JBoss serialization reaches into these on Java 9 and later; Nexus starts its proxy with the same list
const opens = ['java.io', 'java.util', 'java.lang', 'java.lang.reflect', 'java.text']
  .map((pkg) => `--add-opens=java.base/${pkg}=ALL-UNNAMED`);

const serverDir = join(release.dir, 'mage-server');
if (options.server) {
  start('server', 'java', [
    ...opens, '-Xmx1024m', '-Dfile.encoding=UTF-8', '-Dsun.jnu.encoding=UTF-8', '-Dxmage.testMode=true',
    '-jar', onlyJar(join(serverDir, 'lib'), /^mage-server-.*\.jar$/),
  ], serverDir);
}

const runDir = join(cache, 'run', release.label);
mkdirSync(runDir, { recursive: true });
const classPath = [
  join(proxyDir, 'target', `mage-proxy-${release.label}.jar`),
  join(release.dir, 'mage-client', 'lib', '*'),
  ...readdirSync(join(serverDir, 'plugins')).filter((name) => /^mage-deck-.*\.jar$/.test(name)).map((name) => join(serverDir, 'plugins', name)),
].join(':');
start('proxy', 'java', [
  ...opens, '-cp', classPath, 'org.mage.proxy.Main',
  '--host', 'localhost', '--port', options.serverPort, '--wsPort', options.wsPort,
  '--serverConfig', join(serverDir, 'config', 'config.xml'),
], runDir);
console.log(`dev: proxy on ws://127.0.0.1:${options.wsPort}, server localhost:${options.serverPort}`);
