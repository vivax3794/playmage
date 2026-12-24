import { spawn } from 'node:child_process';

/** Runs a command to its end, handing each output line to `onLine`; rejects unless it exits with one of `ok`. */
export function exec(
  command: string,
  args: readonly string[],
  options: { cwd?: string; ok?: readonly number[]; onLine?: (line: string) => void } = {},
): Promise<void> {
  const { cwd, ok = [0], onLine } = options;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const tail: string[] = [];
    const read = (line: string) => {
      tail.push(line);
      if (tail.length > 20) tail.shift();
      onLine?.(line);
    };
    eachLine(child.stdout, read);
    eachLine(child.stderr, read);
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== null && ok.includes(code)) resolve();
      else reject(new Error(`${command} exited with ${code}${tail.length ? `:\n${tail.join('\n')}` : ''}`));
    });
  });
}

export function eachLine(stream: NodeJS.ReadableStream, onLine: (line: string) => void): void {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) if (line.trim() !== '') onLine(line.trimEnd());
  });
  stream.on('end', () => {
    if (rest.trim() !== '') onLine(rest.trimEnd());
  });
}
