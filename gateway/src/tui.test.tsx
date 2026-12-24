import { render } from 'ink-testing-library';
import { describe, expect, test } from 'vitest';
import { parseServers } from './servers.js';
import { Status } from './status.js';
import { StatusScreen } from './tui.js';

const servers = parseServers([
  { id: 'beta-local', home: 'https://xmage.today/', host: 'localhost', port: 17171, local: true },
  { id: 'beta', home: 'https://xmage.today/', host: 'beta.xmage.today', port: 17171 },
]);

const newStatus = () => new Status(servers, { front: 'ws://127.0.0.1:8787/', firstProxy: 8788 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const row = (frame: string, start: string) => frame.split('\n').find((line) => line.startsWith(start)) ?? '';

describe('StatusScreen', () => {
  test('shows each server stage by stage, and the latest log lines', async () => {
    const status = newStatus();
    const screen = render(<StatusScreen status={status} />);
    status.updateFront(() => ({ phase: 'ready', clients: 2 }));
    status.update('beta-local', () => ({
      releaseName: '1.4.63-dev', release: { phase: 'ready' }, build: { phase: 'ready' }, server: { phase: 'ready' },
    }));
    status.update('beta-local', (current) => ({ proxy: { ...current.proxy, phase: 'ready' }, connections: 2 }));
    status.update('beta', () => ({ release: { phase: 'working', detail: 'downloading 40%' } }));
    status.line('beta-local proxy', '[proxy] 52 deck formats');
    await settle();
    const frame = screen.lastFrame() ?? '';
    const local = row(frame, 'localhost:17171');
    expect(local).toContain('1.4.63-dev');
    expect(local).toContain('built');
    expect(local).toMatch(/ws:\/\/127\.0\.0\.1:8788\s+2$/);
    expect(frame.split('\n')[0]).toBe('Playmage gateway  ws://127.0.0.1:8787/  2 clients');
    expect(row(frame, 'beta.xmage.today:17171')).toContain('downloading 40%');
    expect(frame).toContain('beta-local proxy [proxy] 52 deck formats');
    screen.unmount();
  });

  test("shows a local test server's state next to its address until it is up", async () => {
    const status = newStatus();
    const screen = render(<StatusScreen status={status} />);
    status.update('beta-local', () => ({ server: { phase: 'working', detail: 'starting' } }));
    await settle();
    expect(row(screen.lastFrame() ?? '', 'localhost:17171')).toContain('localhost:17171 starting');
    status.update('beta-local', () => ({ server: { phase: 'ready' } }));
    await settle();
    expect(row(screen.lastFrame() ?? '', 'localhost:17171')).not.toContain('starting');
    screen.unmount();
  });
});
