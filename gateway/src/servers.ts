/** One XMage server the gateway offers. */
export interface ServerEntry {
  id: string;
  /** The launcher home whose config.json names the server's release (its `XMage.full` zip). */
  home: string;
  host: string;
  port: number;
  /** Run the release's own server in test mode on `port`, instead of connecting to `host`. */
  local: boolean;
}

export function parseServers(json: unknown): ServerEntry[] {
  if (!Array.isArray(json)) throw new Error('the server list must be a JSON array');
  const ids = new Set<string>();
  return json.map((raw, index) => {
    const at = `server ${index + 1}`;
    if (typeof raw !== 'object' || raw === null) throw new Error(`${at} is not an object`);
    const entry = raw as Record<string, unknown>;
    const text = (key: string) => {
      const value = entry[key];
      if (typeof value !== 'string' || value === '') throw new Error(`${at} needs a "${key}"`);
      return value;
    };
    const id = text('id');
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`${at}: the id "${id}" may only use a-z, 0-9 and -`);
    if (ids.has(id)) throw new Error(`${at}: the id "${id}" is listed twice`);
    ids.add(id);
    const port = entry.port;
    if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`${at} needs a "port" from 1 to 65535`);
    }
    return { id, home: text('home'), host: text('host'), port, local: entry.local === true };
  });
}
