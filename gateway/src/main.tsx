#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { render } from 'ink';
import { Gateway } from './gateway.js';
import { parseServers } from './servers.js';
import { Status } from './status.js';
import { StatusScreen } from './tui.js';

const USAGE = `Usage: npm start -- [options]

  --servers <file>   the server list (default: servers.json next to this package)
  --proxy-port <n>   the first server's proxy port; the next server gets the one after (default: 8788)
  --log              plain log lines instead of the status screen (also when output isn't a terminal)
  --help`;

const gatewayDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    servers: { type: 'string', default: join(gatewayDir, 'servers.json') },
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
const status = new Status(servers, Number(values['proxy-port']));
const gateway = new Gateway(status, { proxyDir: join(gatewayDir, '..', 'proxy'), cache: join(gatewayDir, '.cache') });

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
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

void gateway.start();
