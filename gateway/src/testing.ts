import { once } from 'node:events';
import { WebSocket, WebSocketServer } from 'ws';

type Handler = (method: string, params: unknown[]) => unknown;

/** A stand-in for one server's proxy: answers JSON-RPC calls with `handle` and records what it was sent. */
export async function fakeProxy(handle: Handler) {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(wss, 'listening');
  const sockets: WebSocket[] = [];
  const received: { method?: string; params?: unknown[]; id?: unknown; server?: unknown }[] = [];
  wss.on('connection', (socket) => {
    sockets.push(socket);
    socket.on('message', (data) => {
      const request = JSON.parse(data.toString()) as { id?: unknown; method: string; params?: unknown[] };
      received.push(request);
      if (request.id === undefined) return;
      socket.send(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: handle(request.method, request.params ?? []) }));
    });
  });
  const stop = () => new Promise<void>((resolve) => {
    for (const socket of wss.clients) socket.terminate();
    wss.close(() => resolve());
  });
  return { port: (wss.address() as { port: number }).port, sockets, received, stop };
}

/** A client connection that collects what it is sent. */
export async function testClient(port: number, origin?: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/`, origin ? { origin } : {});
  const messages: string[] = [];
  socket.on('message', (data) => messages.push(data.toString()));
  await once(socket, 'open');
  let nextId = 0;
  const next = async (): Promise<string> => {
    while (messages.length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    return messages.shift() as string;
  };
  /** Sends a call and waits for the reply with its id, keeping other messages for `next`. */
  const call = async (method: string, params: unknown[] = [], extra: object = {}) => {
    const id = ++nextId;
    socket.send(JSON.stringify({ jsonrpc: '2.0', id, method, params, ...extra }));
    for (;;) {
      const index = messages.findIndex((text) => text.startsWith('{') && (JSON.parse(text) as { id?: unknown }).id === id);
      if (index >= 0) return JSON.parse(messages.splice(index, 1)[0]) as { result?: unknown; error?: { code: number; message: string }; server?: string };
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  return { socket, next, call };
}

export const closeCode = (socket: WebSocket) => once(socket, 'close').then(([code]) => code as number);
