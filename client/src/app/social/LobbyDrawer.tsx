import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MessageCircle, MoreHorizontal, Send, X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { inviteLink, toChatLines, type ChatLine } from '../../core/social/chatLine';
import type { TableView, UsersView } from '../../protocol/generated/views';
import { useShallow } from 'zustand/react/shallow';
import { useT } from '../i18n';
import { useTables } from '../queries';
import { shownRoom, shownServer, useLobby, type LobbyMessage, type LobbyTab } from '../stores/lobby';
import { signedInServers, useSession } from '../stores/session';
import { notify } from '../stores/toasts';
import { IconButton } from '../ui/Button';
import { Avatar, Flag } from './Avatar';
import { ChatPanel } from './ChatPanel';
import shell from '../AppShell.module.css';
import styles from './LobbyDrawer.module.css';
import { PUBLIC_ORIGIN } from '../brand';

/** The lobby: the main room's chat and the players online, beside whatever screen is open. */
export function LobbyDrawer() {
  const open = useLobby((state) => state.open);
  const setOpen = useLobby((state) => state.setOpen);
  const tab = useLobby((state) => state.tab);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;
  return (
    <aside className={styles.drawer} aria-label="Lobby">
      <header className={styles.head}>
        <div className={styles.tabs} role="tablist" aria-label="Lobby">
          <Tab id="chat" label="Chat" />
          <Tab id="players" label="Players" />
        </div>
        <IconButton label="Close lobby" icon={<X size={18} />} onClick={() => setOpen(false)} />
      </header>
      <ServerTabs />
      <div className={styles.body} role="tabpanel" aria-label={PANEL_LABEL[tab]}>
        {tab === 'chat' ? <LobbyChat /> : <PlayerList />}
      </div>
    </aside>
  );
}

const PANEL_LABEL: Record<LobbyTab, string> = { chat: 'Lobby chat', players: 'Players online' };

function Tab({ id, label }: { id: LobbyTab; label: string }) {
  const tab = useLobby((state) => state.tab);
  const setOpen = useLobby((state) => state.setOpen);
  const count = useLobby((state) => (id === 'players' ? shownRoom(state).users.length : 0));
  return (
    <button type="button" role="tab" aria-selected={tab === id} className={styles.tab} onClick={() => setOpen(true, id)}>
      {label}{count > 0 ? ` (${count})` : ''}
    </button>
  );
}

/** Signed in to several servers: which one's room the drawer shows, with its unread lines. */
function ServerTabs() {
  const t = useT();
  const servers = useSession(useShallow(signedInServers));
  const shown = useLobby(shownServer);
  const rooms = useLobby((state) => state.rooms);
  const showServer = useLobby((state) => state.showServer);
  if (servers.length < 2) return null;
  return (
    <div className={styles.serverTabs} role="tablist" aria-label={t('lobby.servers')}>
      {servers.map((server) => {
        const unread = rooms[server.id]?.unread ?? 0;
        return (
          <button
            key={server.id}
            type="button"
            role="tab"
            aria-selected={server.id === shown}
            aria-label={unread ? t('lobby.server.unread', { server: server.label, count: unread }) : server.label}
            className={styles.serverTab}
            onClick={() => showServer(server.id)}
          >
            {server.label}
            {unread > 0 && <span className={styles.serverUnread} aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
          </button>
        );
      })}
    </div>
  );
}

const takeLobbyDraft = () => {
  useLobby.getState().takeDraft();
};

/** lobby messages become lines once each, however often the list re-renders */
const parsedMessages = new WeakMap<LobbyMessage, ChatLine[]>();

function linesOf(messages: readonly LobbyMessage[]): ChatLine[] {
  return messages.flatMap((entry) => {
    let lines = parsedMessages.get(entry);
    if (!lines) {
      lines = toChatLines(entry.message, entry.key);
      parsedMessages.set(entry, lines);
    }
    return lines;
  });
}

function LobbyChat() {
  const messages = useLobby((state) => shownRoom(state).messages);
  const lines = useMemo(() => linesOf(messages), [messages]);
  const ready = useLobby((state) => !!shownRoom(state).chatId);
  const users = useLobby((state) => shownRoom(state).users);
  const incoming = useLobby((state) => state.draft);
  const names = useMemo(() => users.map((user) => user.userName ?? '').filter(Boolean), [users]);
  const shown = useLobby(shownServer);
  const me = useSession((state) => state.servers.find((server) => server.id === shown)?.userName);
  return (
    <ChatPanel
      label="Lobby chat"
      lines={lines}
      ready={ready}
      myName={me}
      names={names}
      onSend={(text) => useLobby.getState().send(text)}
      incoming={incoming}
      onIncomingTaken={takeLobbyDraft}
      onLocal={(text) => useLobby.getState().addLocal(text)}
      empty="Nobody has said anything yet. Say hello, or type /help."
    />
  );
}

/** My tables on a server still waiting for players, to invite someone there to. */
function useMyOpenTables(serverId: string | null): TableView[] {
  const { data: tables } = useTables();
  return useMemo(
    () => tables
      .filter(({ server, table }) => server.id === serverId && !table.isTournament && table.tableState === 'WAITING'
        && table.seats?.some((seat) => seat.playerName === server.userName))
      .map(({ table }) => table),
    [tables, serverId],
  );
}

function PlayerList() {
  const users = useLobby((state) => shownRoom(state).users);
  const shown = useLobby(shownServer);
  const me = useSession((state) => state.servers.find((server) => server.id === shown)?.userName ?? '');
  const myTables = useMyOpenTables(shown);
  const sorted = useMemo(() => {
    const rank = (user: UsersView) => (user.userName === me ? 0 : 1);
    return [...users].sort((a, b) => rank(a) - rank(b) || (a.userName ?? '').localeCompare(b.userName ?? '', undefined, { sensitivity: 'base' }));
  }, [users, me]);

  return (
    <div className={styles.players}>
      <ul className={styles.list} aria-label="Players online">
        {sorted.map((user) => <PlayerRow key={user.userName} user={user} me={me} myTables={myTables} />)}
      </ul>
    </div>
  );
}

function PlayerRow({ user, me, myTables }: { user: UsersView; me: string; myTables: TableView[] }) {
  const name = user.userName ?? '';
  const isMe = name === me;
  const status = (user.infoGames ?? '').trim();

  const invite = (table: TableView) => {
    if (!table.tableId) return;
    const link = inviteLink(PUBLIC_ORIGIN, table.tableId);
    void useLobby.getState().send(`/w ${name} Join my table ${table.tableName ?? ''}: ${link}`)
      .then(() => notify('Invite sent', `${name} got a link to ${table.tableName}.`))
      .catch(() => notify("Couldn't send the invite", 'The lobby chat is not connected.', 'error'));
  };

  return (
    <li className={styles.player}>
      <span className={styles.identity}>
        <Avatar name={name} avatarId={user.avatarId} size="sm" />
        <span className={styles.playerName}>
          {name}{isMe ? ' (you)' : ''} <Flag flagName={user.flagName} />
        </span>
      </span>
      {status && <span className={styles.status} title={status}>{status}</span>}
      {!isMe && (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <IconButton label={`Actions for ${name}`} icon={<MoreHorizontal size={16} />} />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className={shell.menu} align="end" sideOffset={6}>
              <DropdownMenu.Item className={shell.menuItem} onSelect={() => useLobby.getState().whisper(name)}>
                <MessageCircle size={16} aria-hidden="true" /> Whisper
              </DropdownMenu.Item>
              {myTables.map((table) => (
                <DropdownMenu.Item key={table.tableId} className={shell.menuItem} onSelect={() => invite(table)}>
                  <Send size={16} aria-hidden="true" /> Invite to {table.tableName}
                </DropdownMenu.Item>
              ))}
              {myTables.length === 0 && (
                <DropdownMenu.Item className={shell.menuItem} disabled>
                  <Send size={16} aria-hidden="true" /> Host a table to invite
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
    </li>
  );
}
