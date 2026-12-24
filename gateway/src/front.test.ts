import { once } from 'node:events';
import { afterEach, describe, expect, test } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { Front } from './front.js';
import { parseServers } from './servers.js';
import { Status } from './status.js';

const servers = parseServers([{ id: 'local', home: 'https://xmage.today/', host: 'localhost', port: 17171, local: true }]);
const stops: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  await Promise.all(stops.splice(0).map((stop) => stop()));
});

/** A stand-in proxy that echoes every message back and remembers the sockets connected to it. */
async function fakeProxy() {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(wss, 'listening');
  const sockets: WebSocket[] = [];
  wss.on('connection', (socket) => {
    sockets.push(socket);
    socket.on('message', (data) => socket.send(`echo ${data.toString()}`));
  });
  stops.push(() => new Promise((resolve) => {
    for (const socket of wss.clients) socket.terminate();
    wss.close(resolve);
  }));
  return { port: (wss.address() as { port: number }).port, sockets };
}

async function startFront(status: Status) {
  const front = new Front(status, { host: '127.0.0.1', port: 0, serverId: 'local' });
  await front.start();
  stops.push(() => front.stop());
  return front;
}

async function connect(front: Front) {
  const client = new WebSocket(`ws://127.0.0.1:${front.port()}/`);
  const messages: string[] = [];
  client.on('message', (data) => messages.push(data.toString()));
  await once(client, 'open');
  stops.push(async () => client.terminate());
  const next = async () => {
    while (messages.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    return messages.shift() as string;
  };
  return { client, next };
}

const closed = (socket: WebSocket) => once(socket, 'close').then(([code]) => code as number);

describe('Front', () => {
  test('answers ping and turns other calls away while the proxy is starting', async () => {
    const status = new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: 8788 });
    status.update('local', (server) => ({ proxy: { ...server.proxy, phase: 'working', detail: 'starting' } }));
    const { client, next } = await connect(await startFront(status));
    client.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: [] }));
    expect(JSON.parse(await next())).toEqual({ jsonrpc: '2.0', id: 1, result: true });
    client.send(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'connectUser', params: ['me'] }));
    const reply = JSON.parse(await next()) as { id: number; error: { message: string } };
    expect(reply.id).toBe(2);
    expect(reply.error.message).toBe('localhost:17171 is still starting (starting). Try again in a moment.');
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

  test('passes messages both ways once the proxy is up, and counts the connection', async () => {
    const proxy = await fakeProxy();
    const status = new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: proxy.port });
    status.update('local', (server) => ({ proxy: { ...server.proxy, phase: 'ready' } }));
    const { client, next } = await connect(await startFront(status));
    client.send('{"first":1}');
    client.send('{"second":2}');
    expect(await next()).toBe('echo {"first":1}');
    expect(await next()).toBe('echo {"second":2}');
    expect(status.get('local').connections).toBe(1);

    client.close();
    await closed(proxy.sockets[0]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(status.get('local').connections).toBe(0);
    expect(status.front().clients).toBe(0);
  });

  test("closes the client with the proxy's code: 4001 stays 4001, a dropped proxy becomes 1012", async () => {
    const proxy = await fakeProxy();
    const status = new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: proxy.port });
    status.update('local', (server) => ({ proxy: { ...server.proxy, phase: 'ready' } }));
    const front = await startFront(status);

    const first = await connect(front);
    first.client.send('hello');
    await first.next();
    proxy.sockets[0].close(4001, 'signed in elsewhere');
    expect(await closed(first.client)).toBe(4001);

    const second = await connect(front);
    second.client.send('hello');
    await second.next();
    proxy.sockets[1].terminate();
    expect(await closed(second.client)).toBe(1012);
  });
});
