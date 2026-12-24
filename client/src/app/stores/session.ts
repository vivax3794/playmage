import { create } from 'zustand';
import { apiOn, DEFAULT_SERVER_URL, rpc, setPlayingOn, type Api } from '../connection';
import { CLOSE_SIGNED_IN_ELSEWHERE, ConnectionError, RPC_ERROR, RpcError, type ConnectionStatus } from '../../core/rpc/RpcClient';
import { forgetOpenGames } from './openGames';
import { readJson, writeJson } from './persist';

export type SessionPhase = 'signedOut' | 'signingIn' | 'signedIn';

/** A server to sign in to: one of the gateway's by its id, or the address itself ('' when it isn't a gateway). */
export interface ServerChoice {
  id: string;
  /** how the player knows it, "beta.xmage.today:17171" */
  label: string;
}

export interface ServerSignIn extends ServerChoice {
  userName: string;
  /** '' for none; kept in memory only, to sign back in after a dropped connection */
  password: string;
}

export interface ServerSession extends ServerChoice {
  phase: SessionPhase;
  /** the server's spelling of the name */
  userName: string;
  roomId: string | null;
  error: string | null;
  /** the server restarted (or forgot this session) while we were signed in */
  expired: boolean;
  /** another sign-in as this player on this server took the session over */
  signedInElsewhere: boolean;
}

/** What a reload signs back in to. */
interface SignedIn {
  serverUrl: string;
  servers: (ServerChoice & { userName: string; passwordless: boolean })[];
  playingOn?: string;
}

/** Server-issued tokens that hand our user (and its tables) back to a later connection, by server key. */
type RestoreTokens = Record<string, { userName: string; token: string }>;

const SIGNED_IN_KEY = 'playmat.signedIn';
const RESTORE_KEY = 'playmat.restoreTokens';

/** Waits between tries to sign back in to a server the gateway is bringing back up. */
export const SIGN_BACK_IN_DELAYS_MS = [1000, 2000, 4000, 8000, 8000, 8000, 8000];

export interface SessionState {
  /** signed in while any server is */
  phase: SessionPhase;
  connection: ConnectionStatus;
  /** the address of the gateway (or of a server) */
  serverUrl: string;
  /** the servers of this sign-in, in the order they were picked */
  servers: ServerSession[];
  /** the server the app plays on: its lobby, tables and games */
  playingOn: string | null;
  /** names the server played on in what the app remembers per server (open games) */
  serverKey: string;
  /** on the server played on */
  userName: string;
  roomId: string | null;
  /** counts logins, including the silent ones after a dropped connection: a server has just handed our games back */
  loginCount: number;
  error: string | null;
  /** the last server left restarted (or forgot this session) while we were signed in: the sign-in screen says so */
  expired: boolean;
  /**
   * another sign-in as this player (another tab or device) took the last server over. Nothing signs back in by
   * itself then, or the two would keep taking it from each other: the sign-in screen offers takeBack
   */
  signedInElsewhere: boolean;
  /** signs in to each server; true when at least one let us in */
  signIn(serverUrl: string, servers: ServerSignIn[]): Promise<boolean>;
  playOn(serverId: string): void;
  signOut(keepGames?: boolean): Promise<void>;
  /** after a reload: sign back in to the servers that need no password or still hold the player for our token */
  resume(): Promise<boolean>;
  /** signed in somewhere else: take those servers back to this device, with what it already has */
  takeBack(): Promise<boolean>;
}

export function serverKey(serverUrl: string, serverId: string): string {
  return serverId ? `${serverUrl}#${serverId}` : serverUrl;
}

/** Accounts sign in with any case and the server answers with its own spelling, so stored logins match either way. */
function sameName(a: string | undefined, b: string): boolean {
  return a?.toLowerCase() === b.toLowerCase();
}

function restoreToken(key: string, userName: string): string {
  const saved = readJson<RestoreTokens>(RESTORE_KEY, {})[key];
  return saved && sameName(saved.userName, userName) ? saved.token : '';
}

function saveRestoreToken(key: string, entry: { userName: string; token: string } | null): void {
  const tokens = { ...readJson<RestoreTokens>(RESTORE_KEY, {}) };
  if (entry) tokens[key] = entry;
  else delete tokens[key];
  writeJson(RESTORE_KEY, tokens);
}

/** The token changes with every login, so ask for the new one each time. */
async function rememberRestoreToken(api: Api, key: string, userName: string): Promise<void> {
  try {
    const token = await api.sessionGetRestoreToken();
    saveRestoreToken(key, token ? { userName, token } : null);
  } catch {
    // a server without restore tokens: reconnects fall back to the server's same-address rule
  }
}

const REFUSED = 'The server refused the login. Check your name and password.';

function describeError(error: unknown): string {
  if (error instanceof ConnectionError) {
    return globalThis.navigator?.onLine !== false
      ? `Can't reach the server. Check the address and that it is running.`
      : `You're offline. Connect to the internet to sit down at the table.`;
  }
  if (error instanceof RpcError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

/** The gateway answers this while it brings a server's proxy up, or when the server dropped the call. */
function worthRetrying(error: unknown): boolean {
  return error instanceof RpcError && (error.code === RPC_ERROR.SERVER_ERROR || error.code === RPC_ERROR.NOT_AUTHORIZED)
    && !error.message.startsWith('Not connected');
}

async function connectTo(serverUrl: string): Promise<void> {
  if (rpc.getStatus() !== 'open' || rpc.getUrl() !== serverUrl) {
    await rpc.connect(serverUrl);
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// kept in memory only, by server key, to log back in after a dropped connection
const passwords = new Map<string, string>();

async function signInTo(serverUrl: string, choice: ServerSignIn): Promise<ServerSession> {
  const key = serverKey(serverUrl, choice.id);
  const api = apiOn(choice.id);
  const session: ServerSession = { id: choice.id, label: choice.label, phase: 'signedOut', userName: choice.userName, roomId: null, error: null, expired: false, signedInElsewhere: false };
  try {
    if (!await api.connectUser(choice.userName, choice.password, restoreToken(key, choice.userName))) return { ...session, error: REFUSED };
    passwords.set(key, choice.password);
    let userName = choice.userName;
    // an account signs in with any case ("john" for John): go on as the server's spelling, the one seats and history use
    try {
      userName = (await api.sessionUserName()) || userName;
    } catch {
      // a server that doesn't say: keep the typed name
    }
    await rememberRestoreToken(api, key, userName);
    const roomId = await api.serverGetMainRoomId();
    return { ...session, phase: 'signedIn', userName, roomId };
  } catch (error) {
    return { ...session, error: describeError(error) };
  }
}

const signedInRecord = () => readJson<SignedIn | null>(SIGNED_IN_KEY, null);

/** The phase and the server played on that follow from the servers' own phases. */
function settled(serverUrl: string, servers: ServerSession[], wanted: string | null): Partial<SessionState> {
  const playing = servers.find((server) => server.id === wanted && server.phase === 'signedIn')
    ?? servers.find((server) => server.phase === 'signedIn');
  setPlayingOn(playing?.id ?? '');
  if (!playing) return { servers, phase: 'signedOut', playingOn: null, roomId: null };
  return { servers, phase: 'signedIn', playingOn: playing.id, serverKey: serverKey(serverUrl, playing.id), userName: playing.userName, roomId: playing.roomId };
}

function rememberSignedIn(state: Pick<SessionState, 'serverUrl' | 'servers' | 'playingOn'>): void {
  writeJson<SignedIn>(SIGNED_IN_KEY, {
    serverUrl: state.serverUrl,
    servers: state.servers.filter((server) => server.phase === 'signedIn').map((server) => ({
      id: server.id,
      label: server.label,
      userName: server.userName,
      passwordless: !passwords.get(serverKey(state.serverUrl, server.id)),
    })),
    playingOn: state.playingOn ?? undefined,
  });
}

const remembered = signedInRecord();

export const useSession = create<SessionState>((set, get) => ({
  phase: 'signedOut',
  connection: rpc.getStatus(),
  serverUrl: remembered?.serverUrl ?? DEFAULT_SERVER_URL,
  servers: [],
  playingOn: null,
  serverKey: '',
  userName: '',
  roomId: null,
  loginCount: 0,
  error: null,
  expired: false,
  signedInElsewhere: false,

  async signIn(serverUrl, choices) {
    const kept = get().servers.filter((server) => server.phase === 'signedIn' && !choices.some((choice) => choice.id === server.id));
    set({
      phase: kept.length ? 'signedIn' : 'signingIn',
      error: null,
      expired: false,
      signedInElsewhere: false,
      serverUrl,
      servers: [...kept, ...choices.map((choice): ServerSession => ({ ...choice, phase: 'signingIn', roomId: null, error: null, expired: false, signedInElsewhere: false }))],
    });
    try {
      await connectTo(serverUrl);
    } catch (error) {
      set({ ...settled(serverUrl, kept, get().playingOn), error: describeError(error) });
      return false;
    }
    const results = await Promise.all(choices.map((choice) => signInTo(serverUrl, choice)));
    const servers = [...kept, ...results];
    const wanted = get().playingOn ?? signedInRecord()?.playingOn ?? null;
    const next = settled(serverUrl, servers, wanted);
    if (next.phase !== 'signedIn') {
      // one server: its reason is the form's; several: each row says its own
      set({ ...next, error: results.length === 1 ? results[0].error : null });
      return false;
    }
    set((state) => ({ ...next, loginCount: state.loginCount + 1 }));
    rememberSignedIn(get());
    return results.some((result) => result.phase === 'signedIn');
  },

  playOn(serverId) {
    const { serverUrl, servers } = get();
    if (!servers.some((server) => server.id === serverId && server.phase === 'signedIn')) return;
    set(settled(serverUrl, servers, serverId));
    rememberSignedIn(get());
  },

  async resume() {
    const record = signedInRecord();
    // signed in somewhere else: signing back in here would sign the other one out, which would do the same
    if (!record?.servers.length || get().phase !== 'signedOut' || get().signedInElsewhere) return false;
    // an account needs its password again unless the server still holds the user for our restore token
    const choices = record.servers
      .filter((server) => server.passwordless || restoreToken(serverKey(record.serverUrl, server.id), server.userName))
      .map((server) => ({ id: server.id, label: server.label, userName: server.userName, password: '' }));
    if (!choices.length) return false;
    const ok = await get().signIn(record.serverUrl, choices);
    if (!ok) set({ error: null });
    return ok;
  },

  async takeBack() {
    const { serverUrl, servers } = get();
    const choices = servers.filter((server) => server.signedInElsewhere).map((server) => ({
      id: server.id,
      label: server.label,
      userName: server.userName,
      password: passwords.get(serverKey(serverUrl, server.id)) ?? '',
    }));
    return choices.length > 0 && get().signIn(serverUrl, choices);
  },

  async signOut(keepGames = false) {
    const { serverUrl, servers } = get();
    const signedIn = servers.filter((server) => server.phase === 'signedIn');
    // signed out before the servers hear of it, so their closing connections aren't taken for drops to recover from
    setPlayingOn('');
    set({ phase: 'signedOut', servers: [], playingOn: null, roomId: null, error: null, expired: false, signedInElsewhere: false });
    await Promise.all(signedIn.map((server) => apiOn(server.id).disconnectSession(keepGames).catch(() => undefined)));
    passwords.clear();
    // leaving for good gives the tables up, so the tokens (and the games to rejoin) are of no use any more
    if (!keepGames) {
      for (const server of servers) {
        const key = serverKey(serverUrl, server.id);
        saveRestoreToken(key, null);
        forgetOpenGames(key, server.userName);
      }
    }
    writeJson<SignedIn>(SIGNED_IN_KEY, { serverUrl, servers: [], playingOn: signedInRecord()?.playingOn });
    rpc.disconnect();
  },
}));

function updateServer(serverId: string, patch: Partial<ServerSession>, overall: Partial<SessionState> = {}): void {
  const state = useSession.getState();
  const servers = state.servers.map((server) => (server.id === serverId ? { ...server, ...patch } : server));
  const next = settled(state.serverUrl, servers, state.playingOn);
  useSession.setState(next.phase === 'signedOut' ? { ...next, ...overall } : next);
}

function signedInOn(serverId: string | null): ServerSession[] {
  return useSession.getState().servers.filter((server) => server.phase === 'signedIn' && (serverId === null || server.id === serverId));
}

/**
 * The server no longer knows us (it restarted, or dropped the session): our tables and games there are gone, and an
 * account needs its password again. With no server left, back to the sign-in screen, which says why.
 */
function expire(serverId: string): void {
  const [server] = signedInOn(serverId);
  if (!server) return;
  const state = useSession.getState();
  const key = serverKey(state.serverUrl, serverId);
  passwords.delete(key);
  saveRestoreToken(key, null);
  forgetOpenGames(key, server.userName);
  updateServer(serverId, { phase: 'signedOut', roomId: null, expired: true }, { error: null, expired: true });
  rememberSignedIn(useSession.getState());
}

/**
 * Another sign-in as this player took the session over: on one server, or on the whole connection (null). Our tables
 * and games there belong to that one now, so the restore token and the games to rejoin are kept (takeBack brings them
 * back), but nothing signs in again by itself.
 */
function signedInElsewhere(serverId: string | null): void {
  for (const server of signedInOn(serverId)) {
    updateServer(server.id, { phase: 'signedOut', roomId: null, signedInElsewhere: true }, { error: null, expired: false, signedInElsewhere: true });
  }
}

/** A fresh session on the server (a reconnect, or the gateway's new connection to it): log back in with the restore token. */
async function signBackIn(serverId: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const [server] = signedInOn(serverId);
    if (!server) return;
    const key = serverKey(useSession.getState().serverUrl, serverId);
    const api = apiOn(serverId);
    try {
      // refused: an account the server no longer holds for our token (it restarted) wants its password again
      if (!await api.connectUser(server.userName, passwords.get(key) ?? '', restoreToken(key, server.userName))) return expire(serverId);
      await rememberRestoreToken(api, key, server.userName);
      const roomId = await api.serverGetMainRoomId();
      // the main room is made when the server starts: a new one means a new server, without our tables
      if (server.roomId && roomId !== server.roomId) return expire(serverId);
      useSession.setState((state) => ({ loginCount: state.loginCount + 1 }));
      return;
    } catch (error) {
      if (worthRetrying(error) && attempt < SIGN_BACK_IN_DELAYS_MS.length) {
        await delay(SIGN_BACK_IN_DELAYS_MS[attempt]);
        continue;
      }
      updateServer(serverId, { phase: 'signedOut', roomId: null, error: describeError(error) }, { error: describeError(error) });
      return;
    }
  }
}

rpc.onStatus((connection) => {
  useSession.setState({ connection });
  const state = useSession.getState();
  if (connection === 'closed' && state.phase === 'signedIn') {
    setPlayingOn('');
    useSession.setState({
      phase: 'signedOut',
      playingOn: null,
      roomId: null,
      error: 'The connection to the server was lost.',
      servers: state.servers.map((server) => ({ ...server, phase: 'signedOut', roomId: null })),
    });
  }
  // a reconnect opens a fresh session on every server: log back in to get our tables back
  if (connection === 'open' && state.phase === 'signedIn') {
    for (const server of signedInOn(null)) void signBackIn(server.id);
  }
});

rpc.onServerClosed(({ server, code }) => {
  if (code === CLOSE_SIGNED_IN_ELSEWHERE) signedInElsewhere(server);
  else void signBackIn(server);
});

// a call the server turned away because this connection has no session there any more
rpc.onSessionLost((_method, server) => {
  const playingOn = useSession.getState().playingOn;
  const lost = server ?? playingOn;
  if (lost !== null) expire(lost);
});

rpc.onSignedInElsewhere((server) => signedInElsewhere(server));
