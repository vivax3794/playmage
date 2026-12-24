#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { render } from 'ink';
import { Front } from './front.js';
import { Gateway } from './gateway.js';
import { parseServers } from './servers.js';
import { Status } from './status.js';
import { StatusScreen } from './tui.js';

const USAGE = `Usage: npm start -- [options]

  --servers <file>   the server list (default: servers.json next to this package)
  --host <address>   where clients connect (default: 127.0.0.1)
  --port <n>         the port clients connect to: ws://<host>:<n>/ (default: 8787)
  --allowed-origins <list>
                     the web pages allowed to connect, as exact origins, comma-separated
                     (default: pages from localhost, and scripts)
  --proxy-port <n>   the first server's proxy port; the next server gets the one after (default: 8788)
  --log              plain log lines instead of the status screen (also when output isn't a terminal)
  --help`;

const gatewayDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    servers: { type: 'string', default: join(gatewayDir, 'servers.json') },
    host: { type: 'string', default: '127.0.0.1' },
    port: { type: 'string', default: '8787' },
    'allowed-origins': { type: 'string', default: '' },
    'proxy-port': { type: 'string', default: '8788' },
    log: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const servers = parseServers(JSON.parse(readFileSync(values.servers, 'utf8')));
if (servers.length === 0) {
  console.error(`${values.servers} lists no servers`);
  process.exit(1);
}
const address = `ws://${values.host}:${values.port}/`;
const status = new Status(servers, { front: address, firstProxy: Number(values['proxy-port']) });
const allowedOrigins = new Set(values['allowed-origins'].split(',').map((origin) => origin.trim()).filter(Boolean));
const front = new Front(status, { host: values.host, port: Number(values.port), primary: servers[0].id, allowedOrigins });
const gateway = new Gateway(status, { proxyDir: join(gatewayDir, '..', 'proxy'), cache: join(gatewayDir, '.cache') });

// a port already taken is most often another gateway, whose servers and proxies hold the same ports and folders
try {
  await front.start();
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`Can't take clients on ${address}: ${reason}. Is another gateway running? Stop it first.`);
  process.exit(1);
}

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await front.stop();
  await gateway.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

if (values.log || !process.stdout.isTTY) {
  status.on('line', (line) => console.log(`[${line.source}] ${line.text}`));
  let shown = '';
  status.on('change', () => {
    let between = false;
    const summary = status.servers().map((server) => {
      const stages = [server.release, server.build, server.server, server.proxy].filter((stage) => stage !== undefined);
      const current = stages.find((stage) => stage.phase !== 'ready') ?? server.proxy;
      // a later stage waits only for the moment before it starts
      if (current.phase === 'waiting' && current !== server.release) between = true;
      return `${server.entry.id}: ${current.phase}${current.detail ? ` (${current.detail})` : ''}`;
    }).join(', ');
    if (between || /downloading \d/.test(summary)) return;
    if (summary !== shown) console.log(`[gateway] ${summary}`);
    shown = summary;
  });
} else {
  const app = render(<StatusScreen status={status} />, { exitOnCtrlC: false });
  process.on('exit', () => app.unmount());
}

status.line('gateway', `clients connect to ${address}; calls naming no server go to ${servers[0].host}:${servers[0].port}`);
void gateway.start();
