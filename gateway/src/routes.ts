const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Which server each id belongs to. Rooms, tables, games, drafts, tournaments and chats are named by random UUIDs, so
 * every UUID a server sends belongs to that server, and a call carrying one goes there.
 */
export class Routes {
  private readonly owners = new Map<string, string>();

  /** Notes every UUID in a reply or callback from a server. */
  learn(value: unknown, serverId: string): void {
    if (typeof value === 'string') {
      if (UUID.test(value) && !this.owners.has(value)) this.owners.set(value, serverId);
    } else if (Array.isArray(value)) {
      for (const item of value) this.learn(item, serverId);
    } else if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        this.learn(key, serverId);
        this.learn(item, serverId);
      }
    }
  }

  /** The server owning the first known UUID among a call's parameters. */
  serverOf(params: unknown): string | undefined {
    if (typeof params === 'string') return this.owners.get(params);
    if (Array.isArray(params)) {
      for (const item of params) {
        const found = this.serverOf(item);
        if (found) return found;
      }
    } else if (params !== null && typeof params === 'object') {
      return this.serverOf(Object.values(params));
    }
    return undefined;
  }

  get size(): number {
    return this.owners.size;
  }
}
