import { once } from 'node:events';
import { afterEach, describe, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import { Front } from './front.js';
import { parseServers } from './servers.js';
import { Status } from './status.js';
import { closeCode, fakeProxy, testClient } from './testing.js';

const servers = parseServers([{ id: 'local', home: 'https://xmage.today/', host: 'localhost', port: 17171, local: true }]);
const stops: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  await Promise.all(stops.splice(0).map((stop) => stop()));
});

async function startFront(status: Status) {
  const front = new Front(status, { host: '127.0.0.1', port: 0, primary: 'local' });
  await front.start();
  stops.push(() => front.stop());
  return front;
}

async function upProxy() {
  const proxy = await fakeProxy((method) => `${method} answered`);
  stops.push(proxy.stop);
  const status = new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: proxy.port });
  status.update('local', (server) => ({ proxy: { ...server.proxy, phase: 'ready' } }));
  return { proxy, status };
}

describe('Front', () => {
  test('answers ping and turns other calls away while the proxy is starting', async () => {
    const status = new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: 8788 });
    status.update('local', (server) => ({ proxy: { ...server.proxy, phase: 'working', detail: 'starting' } }));
    const client = await testClient((await startFront(status)).port() as number);
    expect(await client.call('ping')).toMatchObject({ result: true, server: 'local' });
    const reply = await client.call('connectUser', ['me']);
    expect(reply.error?.message).toBe('localhost:17171 is still starting (starting). Try again in a moment.');
    expect(status.front().clients).toBe(1);
  });

  test('refuses pages from other sites', async () => {
    const status = new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: 8788 });
    const front = await startFront(status);
    const client = new WebSocket(`ws://127.0.0.1:${front.port()}/`, { origin: 'https://example.com' });
    const [error] = (await once(client, 'error')) as [Error];
    expect(error.message).toContain('401');
    expect(status.front().clients).toBe(0);
  });

  test('passes calls through once the proxy is up, and counts the connection', async () => {
    const { proxy, status } = await upProxy();
    const client = await testClient((await startFront(status)).port() as number);
    expect(await client.call('serverInfo')).toMatchObject({ result: 'serverInfo answered', server: 'local' });
    expect(status.get('local').connections).toBe(1);

    client.socket.close();
    await closeCode(proxy.sockets[0]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(status.get('local').connections).toBe(0);
    expect(status.front().clients).toBe(0);
  });

  test("closes a client that names no server with the proxy's code: 4001 stays, a dropped proxy is 1012", async () => {
    const { proxy, status } = await upProxy();
    const front = await startFront(status);

    const first = await testClient(front.port() as number);
    await first.call('serverInfo');
    proxy.sockets[0].close(4001, 'signed in elsewhere');
    expect(await closeCode(first.socket)).toBe(4001);

    const second = await testClient(front.port() as number);
    await second.call('serverInfo');
    proxy.sockets[1].terminate();
    expect(await closeCode(second.socket)).toBe(1012);
  });
});
