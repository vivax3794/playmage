/**
 * Whether a web page may connect. A browser sends any page's origin with its WebSocket handshake and no CORS rule
 * applies, so without this check every site the player opens could reach the gateway on localhost and act as them.
 * Connections without an origin (scripts, tests) and pages from localhost are allowed; with an allow list, only its
 * exact origins are.
 */
export function originAllowed(origin: string | undefined, allowed: ReadonlySet<string>): boolean {
  if (!origin) return true;
  if (allowed.size > 0) return allowed.has(origin);
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  } catch {
    return false;
  }
}
