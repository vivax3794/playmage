import { afterEach, describe, expect, test } from 'vitest';
import { Front } from './front.js';
import { SERVER_CLOSED } from './link.js';
import { parseServers } from './servers.js';
import { Status } from './status.js';
import { fakeProxy, testClient } from './testing.js';

const ROOM = { a: '11111111-1111-4111-8111-111111111111', b: '22222222-2222-4222-8222-222222222222' };
const TABLE = { a: '33333333-3333-4333-8333-333333333333', b: '44444444-4444-4444-8444-444444444444' };

const servers = parseServers([
  { id: 'a', home: 'https://xmage.today/', host: 'a.example', port: 17171 },
  { id: 'b', home: 'https://xmage.today/', host: 'b.example', port: 17171 },
]);
const stops: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  await Promise.all(stops.splice(0).map((stop) => stop()));
});

/** Two servers, each with its own room and one table in it; every call answers which server took it. */
async function twoServers() {
  const proxies = await Promise.all((['a', 'b'] as const).map((id) => fakeProxy((method) => {
    if (method === 'serverGetMainRoomId') return ROOM[id];
    if (method === 'roomGetAllTables') return [{ tableId: TABLE[id], tableName: `${id}'s table` }];
    return `${method} on ${id}`;
  })));
  for (const proxy of proxies) stops.push(proxy.stop);
  const status = new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: 0 });
  proxies.forEach((proxy, index) => {
    status.update(servers[index].id, (server) => ({ proxy: { ...server.proxy, phase: 'ready', port: proxy.port } }));
  });
  const front = new Front(status, { host: '127.0.0.1', port: 0, primary: 'a' });
  await front.start();
  stops.push(() => front.stop());
  const client = await testClient(front.port() as number);
  return { proxies, status, client };
}

describe('ClientLink', () => {
  test('sends a call to the server it names, else to the one owning an id in it, else to the primary', async () => {
    const { client } = await twoServers();
    expect(await client.call('serverGetMainRoomId', [], { server: 'b' })).toEqual({ jsonrpc: '2.0', id: 1, result: ROOM.b, server: 'b' });
    expect(await client.call('serverGetMainRoomId', [], { server: 'a' })).toMatchObject({ result: ROOM.a, server: 'a' });

    // b's room id routes the table list to b, and b's table id routes the join there
    expect(await client.call('roomGetAllTables', [ROOM.b])).toMatchObject({ server: 'b' });
    expect(await client.call('roomJoinTable', ['', ROOM.b, TABLE.b, 'me'])).toMatchObject({ result: 'roomJoinTable on b' });
    expect(await client.call('roomJoinTable', ['', ROOM.a, TABLE.a, 'me'])).toMatchObject({ result: 'roomJoinTable on a' });

    expect(await client.call('getServerState')).toMatchObject({ result: 'getServerState on a', server: 'a' });
  });

  test('lists the servers', async () => {
    const { client } = await twoServers();
    expect((await client.call('gatewayServers')).result).toEqual([
      { id: 'a', host: 'a.example', port: 17171, local: false, release: null, ready: true },
      { id: 'b', host: 'b.example', port: 17171, local: false, release: null, ready: true },
    ]);
  });

  test('refuses a server it does not know', async () => {
    const { client } = await twoServers();
    expect((await client.call('serverInfo', [], { server: 'c' })).error).toEqual({ code: -32602, message: 'No server "c"' });
  });

  test('keeps the client connected when one named server closes, failing what that server had not answered', async () => {
    const { proxies, client } = await twoServers();
    await client.call('serverInfo', [], { server: 'a' });
    await client.call('serverInfo', [], { server: 'b' });
    proxies[1].sockets[0].close(4001, 'signed in elsewhere');
    expect(JSON.parse(await client.next())).toEqual({ method: SERVER_CLOSED, server: 'b', data: { code: 4001, reason: 'signed in elsewhere' } });
    expect(await client.call('serverInfo', [], { server: 'a' })).toMatchObject({ result: 'serverInfo on a' });
    // the next call for b opens a new connection there
    expect(await client.call('serverInfo', [], { server: 'b' })).toMatchObject({ result: 'serverInfo on b' });
    expect(proxies[1].sockets).toHaveLength(2);
  });

  test('passes a callback through with its server, and sends every server the notifications sent so far', async () => {
    const { proxies, client } = await twoServers();
    client.socket.send(JSON.stringify({ jsonrpc: '2.0', method: 'setCapabilities', params: [[]] }));
    await client.call('serverInfo', [], { server: 'b' });
    expect(proxies[1].received.map((request) => request.method)).toEqual(['setCapabilities', 'serverInfo']);
    expect(proxies[1].received[1].server).toBeUndefined();

    proxies[1].sockets[0].send(JSON.stringify({ method: 'CHATMESSAGE', objectId: ROOM.b, messageId: 1, data: {} }));
    expect(JSON.parse(await client.next())).toEqual({ server: 'b', method: 'CHATMESSAGE', objectId: ROOM.b, messageId: 1, data: {} });
  });
});
