import { describe, expect, test } from 'vitest';
import { Supervised } from './child.js';

function waitFor(check: () => boolean, ms = 5_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = setInterval(() => {
      if (check()) {
        clearInterval(poll);
        resolve();
      } else if (Date.now() - started > ms) {
        clearInterval(poll);
        reject(new Error('timed out'));
      }
    }, 20);
  });
}

describe('Supervised', () => {
  test('reports ready from its output and restarts after a crash', async () => {
    const states: string[] = [];
    const lines: string[] = [];
    const child = new Supervised({
      name: 'test',
      command: process.execPath,
      args: ['-e', 'console.log("up"); setTimeout(() => process.exit(3), 50)'],
      cwd: process.cwd(),
      ready: /^up$/,
      onLine: (line) => lines.push(line),
      onState: (state, detail) => states.push(detail ? `${state}: ${detail}` : state),
    });
    child.start();
    await waitFor(() => states.filter((state) => state === 'ready').length === 2);
    await child.stop();
    expect(states.slice(0, 4)).toEqual(['starting', 'ready', 'restarting: exited (3), again in 1 s', 'starting']);
    expect(lines.slice(0, 2)).toEqual(['up', 'up']);
  });

  test('stop ends a running process and keeps it down', async () => {
    const states: string[] = [];
    const child = new Supervised({
      name: 'test',
      command: process.execPath,
      args: ['-e', 'console.log("up"); setInterval(() => {}, 1000)'],
      cwd: process.cwd(),
      ready: /^up$/,
      onLine: () => {},
      onState: (state) => states.push(state),
    });
    child.start();
    await waitFor(() => states.includes('ready'));
    await child.stop();
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    expect(states).toEqual(['starting', 'ready']);
  });
});
