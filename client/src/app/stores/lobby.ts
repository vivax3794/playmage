import { create } from 'zustand';
import { apiOn, events } from '../connection';
import { stripMarkup } from '../../core/game/prompt';
import type { ChatMessage, UsersView } from '../../protocol/generated/views';
import { attention } from './attention';
import { useGames } from './games';
import { signedInServers, useSession, type ServerSession } from './session';
import { notify } from './toasts';

const MAX_LINES = 300;
export const PRESENCE_POLL_MS = 10_000;

export type LobbyTab = 'chat' | 'players';

/** A lobby chat message as received; the drawer turns these into lines when it is opened. */
export interface LobbyMessage {
  key: string;
  message: ChatMessage;
}

/** One server's main room: its chat and who is online there. */
export interface LobbyRoom {
  chatId: string | null;
  messages: LobbyMessage[];
  /** chat lines from others since this room's chat was last on screen */
  unread: number;
  users: UsersView[];
}

const EMPTY_ROOM: LobbyRoom = { chatId: null, messages: [], unread: 0, users: [] };

/**
 * The main room of every signed-in server: its chat, followed from login on (whispers reach the player wherever they
 * are), and who is online. The drawer in the shell shows one server's room at a time; whispers also surface as
 * toasts.
 */
interface LobbyState {
  rooms: Record<string, LobbyRoom>;
  /** the server whose room the drawer shows; the first signed-in one when unset or gone */
  server: string | null;
  /** the drawer is open, on this tab */
  open: boolean;
  /** chat, or who is online */
  tab: LobbyTab;
  /** text to put in the chat box (a whisper started from the player list); the box takes it and clears it */
  draft: string | null;
  /** client-side lines (help): shown in the shown room's chat only */
  addLocal(text: string): void;
  setOpen(open: boolean, tab?: LobbyState['tab']): void;
  showServer(server: string): void;
  /** starts a whisper to a player in a server's room, the shown one by default */
  whisper(name: string, server?: string): void;
  takeDraft(): string | null;
  /** says something in the shown room's chat */
  send(text: string): Promise<void>;
  /** asks each signed-in server who is online */
  refreshUsers(): Promise<void>;
}

let seq = 0;

/** The server whose room the drawer shows. */
export function shownServer(state: Pick<LobbyState, 'rooms' | 'server'>): string | null {
  if (state.server !== null && state.server in state.rooms) return state.server;
  return signedInServers(useSession.getState()).find((server) => server.id in state.rooms)?.id ?? null;
}

export function shownRoom(state: Pick<LobbyState, 'rooms' | 'server'>): LobbyRoom {
  const server = shownServer(state);
  return (server !== null && state.rooms[server]) || EMPTY_ROOM;
}

export function totalUnread(state: Pick<LobbyState, 'rooms'>): number {
  return Object.values(state.rooms).reduce((sum, room) => sum + room.unread, 0);
}

/** Players online across the servers, each server's count added up. */
export function totalOnline(state: Pick<LobbyState, 'rooms'>): number {
  return Object.values(state.rooms).reduce((sum, room) => sum + room.users.length, 0);
}

function sessionOf(server: string): ServerSession | undefined {
  return signedInServers(useSession.getState()).find((each) => each.id === server);
}

function updateRoom(server: string, update: (room: LobbyRoom) => Partial<LobbyRoom>): void {
  useLobby.setState((state) => {
    const room = state.rooms[server];
    if (!room) return {};
    return { rooms: { ...state.rooms, [server]: { ...room, ...update(room) } } };
  });
}

async function refreshUsersOn(server: ServerSession): Promise<void> {
  if (!server.roomId) return;
  const rooms = await apiOn(server.id).roomGetUsers(server.roomId).catch(() => null);
  if (rooms) updateRoom(server.id, () => ({ users: rooms[0]?.usersView ?? [] }));
}

export const useLobby = create<LobbyState>((set, get) => ({
  rooms: {},
  server: null,
  open: false,
  tab: 'chat',
  draft: null,

  addLocal(text) {
    const server = shownServer(get());
    if (server === null) return;
    const local: LobbyMessage = { key: `l${seq++}`, message: { message: text, messageType: 'USER_INFO', time: Date.now() } };
    updateRoom(server, (room) => ({ messages: [...room.messages, local].slice(-MAX_LINES) }));
  },
  setOpen(open, tab) {
    // the lists aren't polled during a game; opening the drawer brings them up to date
    if (open && !get().open && playing()) void get().refreshUsers();
    const nextTab = tab ?? get().tab;
    set({ open, tab: nextTab });
    if (open && nextTab === 'chat') markRead();
  },
  showServer(server) {
    set({ server });
    if (get().open && get().tab === 'chat') markRead();
  },
  whisper(name, server) {
    set((state) => ({ open: true, tab: 'chat', draft: `/w ${name} `, server: server ?? state.server }));
    markRead();
  },
  takeDraft() {
    const draft = get().draft;
    if (draft !== null) set({ draft: null });
    return draft;
  },
  async send(text) {
    const server = shownServer(get());
    const chatId = server === null ? null : get().rooms[server]?.chatId;
    const session = server === null ? undefined : sessionOf(server);
    if (!chatId || !session || !text.trim()) return;
    await apiOn(session.id).chatSendMessage(chatId, session.userName, text.trim());
  },
  async refreshUsers() {
    await Promise.all(signedInServers(useSession.getState()).map(refreshUsersOn));
  },
}));

/** the shown room's chat is on screen: nothing in it is unread */
function markRead(): void {
  const server = shownServer(useLobby.getState());
  if (server !== null) updateRoom(server, () => ({ unread: 0 }));
}

events.on('CHATMESSAGE', (message, event) => {
  if (!message) return;
  const state = useLobby.getState();
  const holds = (id: string) => !!state.rooms[id]?.chatId && state.rooms[id].chatId === event.objectId;
  const server = event.server != null && holds(event.server) ? event.server : Object.keys(state.rooms).find(holds);
  if (server === undefined) return;
  const me = sessionOf(server)?.userName ?? '';
  const who = message.username || null;
  const type = message.messageType;
  const fromOther = !!who && who !== me && (type === 'TALK' || type === 'WHISPER_FROM');
  const onScreen = state.open && state.tab === 'chat' && shownServer(state) === server;
  updateRoom(server, (room) => ({
    messages: [...room.messages, { key: `m${seq++}`, message }].slice(-MAX_LINES),
    unread: fromOther && !onScreen ? room.unread + 1 : room.unread,
  }));
  if (type === 'WHISPER_FROM' && who) {
    const text = stripMarkup(message.message);
    const several = signedInServers(useSession.getState()).length > 1;
    const label = sessionOf(server)?.label;
    const title = several && label ? `Whisper from ${who} on ${label}` : `Whisper from ${who}`;
    const reply = () => useLobby.getState().whisper(who, server);
    if (!onScreen) notify(title, text, 'info', { label: 'Reply', run: reply });
    attention(title, text, { kind: 'whispers', tag: `whisper:${server}:${who}`, onClick: reply });
  }
});

let poll: ReturnType<typeof setInterval> | null = null;

/** in a game as a player: who is online can wait, so the server answers the game first */
export function playing(): boolean {
  return Object.values(useGames.getState().sessions).some((session) => session.store.getState().mode === 'play');
}

function stopPolling(): void {
  if (poll) clearInterval(poll);
  poll = null;
}

function joinRoom(server: ServerSession): void {
  if (!server.roomId) return;
  const api = apiOn(server.id);
  api.chatFindByRoom(server.roomId)
    .then(async (chatId) => {
      if (!chatId) return;
      await api.chatJoin(chatId, server.userName);
      updateRoom(server.id, () => ({ chatId }));
    })
    .catch(() => undefined);
  void refreshUsersOn(server);
}

// each login joins the main rooms' chats (again) and starts watching who is online; a server signed out of leaves
useSession.subscribe((state, previous) => {
  const servers = state.phase === 'signedIn' ? signedInServers(state) : [];
  const rooms = useLobby.getState().rooms;
  const kept = Object.fromEntries(Object.entries(rooms).filter(([id]) => servers.some((server) => server.id === id)));
  const added = servers.filter((server) => !(server.id in rooms));
  if (Object.keys(kept).length !== Object.keys(rooms).length || added.length > 0) {
    useLobby.setState({ rooms: { ...kept, ...Object.fromEntries(added.map((server) => [server.id, { ...EMPTY_ROOM }])) } });
  }
  if (servers.length === 0) {
    stopPolling();
    return;
  }
  // a login (or one signed back in to) is a new session there: its chats are joined anew
  if (state.loginCount !== previous.loginCount) servers.forEach(joinRoom);
  else added.forEach(joinRoom);
  if (!poll) {
    poll = setInterval(() => {
      if (useSession.getState().connection !== 'open') return;
      if (playing() && !useLobby.getState().open) return;
      void useLobby.getState().refreshUsers();
    }, PRESENCE_POLL_MS);
  }
});
