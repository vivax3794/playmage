import { Bot, Eye, Link2, Lock, MessageSquare, Plus, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { apiOn } from '../connection';
import { mayPlay, requireLegal } from '../decks/deckCheck';
import { toWire } from '../decks/deckModel';
import { useT } from '../i18n';
import { refreshTables, useServerState, useTables, type ServerTable, type TableList } from '../queries';
import { useDecks } from '../stores/decks';
import { useDeckRoster } from '../stores/useDeckRoster';
import { signedInServers, useSession } from '../stores/session';
import { notify } from '../stores/toasts';
import type { TableView } from '../../protocol/generated/views';
import { Button, IconButton } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { warmDeck } from '../ui/imageCache';
import { Zone } from '../ui/Zone';
import { formatMenu, formatRules, gameTypesFor, isCommanderFormat } from '../../core/decks/formats';
import { DEFAULT_ADVANCED, matchOptions, type TableAdvanced } from '../../core/game/tableSetup';
import { inviteLink } from '../../core/social/chatLine';
import { ChatPanel } from '../social/ChatPanel';
import { useChatRoom } from '../social/useChatRoom';
import { joinTable } from './joinTable';
import { TableAdvancedFields } from './TableAdvancedFields';
import { AiSeatFields } from './AiSeatFields';
import { aiSeatsFor, gameAis, MIRROR_DECK, type AiSeat } from './aiSeats';
import styles from './TablesScreen.module.css';
import { PUBLIC_ORIGIN } from '../brand';

const FREEFORM = 'Constructed - Freeform';

const STATE_LABEL: Record<string, string> = {
  WAITING: 'Waiting for players',
  READY_TO_START: 'Ready to start',
  STARTING: 'Starting',
  DRAFTING: 'Drafting',
  CONSTRUCTING: 'Building decks',
  DUELING: 'Playing',
  SIDEBOARDING: 'Sideboarding',
  FINISHED: 'Finished',
};

/** Every table on the servers you're signed in to: join one with your selected deck, watch a game, or host your own. */
export function TablesScreen() {
  const location = useLocation();
  const { data: tables, lists, isLoading } = useTables();
  const several = useSession((state) => signedInServers(state).length > 1);
  const decks = useDecks();
  const roster = useDeckRoster();
  const selectedDeck = roster.find((deck) => deck.id === decks.selectedId) ?? roster[0] ?? null;
  const [hostOpen, setHostOpen] = useState(!!(location.state as { host?: string } | null)?.host);
  const [busyTable, setBusyTable] = useState<string | null>(null);
  // a passworded table asks for the password in a dialog before joining
  const [locked, setLocked] = useState<ServerTable | null>(null);
  const [tablePassword, setTablePassword] = useState('');

  useEffect(() => {
    if (!decks.loaded) void decks.refresh();
  }, [decks]);

  const games = tables.filter(({ table }) => !table.isTournament);
  const mine = games.filter(({ server, table }) => table.seats?.some((seat) => seat.playerName === server.userName) && table.tableState !== 'FINISHED');
  const open = games.filter((entry) => entry.table.tableState === 'WAITING' && !mine.includes(entry));
  const running = games.filter((entry) => entry.table.tableState !== 'WAITING' && entry.table.tableState !== 'FINISHED' && !mine.includes(entry));
  const badge = (entry: ServerTable) => (several ? entry.server.label : undefined);

  async function join(entry: ServerTable, password?: string) {
    const { table } = entry;
    if (!table.tableId || !selectedDeck) return;
    if (table.passworded && password === undefined) {
      setTablePassword('');
      setLocked(entry);
      return;
    }
    setBusyTable(table.tableId);
    try {
      await joinTable(entry, selectedDeck.id, password ?? '');
    } catch (error) {
      notify("Couldn't join", error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusyTable(null);
    }
  }

  async function watch({ server, table }: ServerTable) {
    if (!server.roomId || !table.tableId) return;
    const ok = await apiOn(server.id).roomWatchTable(server.roomId, table.tableId).catch(() => false);
    if (!ok) notify("Can't watch this game", 'The table does not allow spectators.', 'error');
  }

  return (
    <div className={styles.page}>
      <ServerLine lists={lists} />
      <div className={styles.columns}>
        <Zone
          label="Open tables"
          aside={<Button size="sm" variant="print" icon={<Plus size={16} />} onClick={() => setHostOpen(true)}>Host a table</Button>}
          className={styles.list}
        >
          {mine.length > 0 && (
            <div className={styles.group}>
              <h3 className={styles.groupLabel}>Your tables</h3>
              {mine.map((entry) => (
                <MyTable key={tableKey(entry)} entry={entry} server={badge(entry)} />
              ))}
            </div>
          )}
          <div className={styles.group}>
            {open.length === 0 && !isLoading && (
              <p className={styles.empty}>No open tables. Host one to invite a friend or play the AI.</p>
            )}
            {open.map((entry) => (
              <TableRow key={tableKey(entry)} table={entry.table} server={badge(entry)}>
                <Button size="sm" busy={busyTable === entry.table.tableId} disabled={!selectedDeck} onClick={() => void join(entry)}>
                  Join
                </Button>
              </TableRow>
            ))}
          </div>
        </Zone>

        <Zone label="Games in progress" className={styles.list}>
          {running.length === 0 && <p className={styles.empty}>No games are being played.</p>}
          {running.map((entry) => (
            <TableRow key={tableKey(entry)} table={entry.table} server={badge(entry)}>
              {entry.table.spectatorsAllowed && (
                <Button size="sm" variant="quiet" icon={<Eye size={16} />} onClick={() => void watch(entry)}>Watch</Button>
              )}
            </TableRow>
          ))}
        </Zone>
      </div>
      <p className={styles.deckNote}>
        Joining with <strong>{selectedDeck?.name ?? 'no deck'}</strong>. Change it in Decks.
      </p>
      <Dialog
        open={!!locked}
        onOpenChange={(open) => !open && setLocked(null)}
        title="Table password"
        description={locked ? `${locked.table.tableName} is private. Ask the host for its password.` : undefined}
        width="sm"
        footer={(
          <>
            <Button variant="quiet" onClick={() => setLocked(null)}>Cancel</Button>
            <Button
              variant="decision"
              disabled={!tablePassword}
              onClick={() => {
                const table = locked!;
                setLocked(null);
                void join(table, tablePassword);
              }}
            >
              Join
            </Button>
          </>
        )}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!locked || !tablePassword) return;
            const table = locked;
            setLocked(null);
            void join(table, tablePassword);
          }}
        >
          <Field label="Password" type="password" value={tablePassword} onChange={(event) => setTablePassword(event.target.value)} autoFocus />
        </form>
      </Dialog>
      <HostDialog open={hostOpen} onOpenChange={setHostOpen} deckId={selectedDeck?.id ?? null} />
    </div>
  );
}

const tableKey = ({ server, table }: ServerTable) => `${server.id}:${table.tableId}`;

/** Each server of this sign-in: whether we're in, under which name, and how its table list is doing. */
function ServerLine({ lists }: { lists: TableList[] }) {
  const t = useT();
  const servers = useSession((state) => state.servers);
  return (
    <ul className={styles.servers} aria-label={t('tables.servers')}>
      {servers.map((server) => {
        const list = lists.find((each) => each.serverId === server.id);
        let state: string = server.phase;
        let detail: string;
        let why: string | undefined;
        if (server.phase === 'signedIn') {
          const tables = list?.count == null ? t('tables.server.listing') : t('tables.server.tables', { count: list.count });
          if (list?.error) {
            state = 'trouble';
            why = list.error;
          }
          detail = `${t('login.server.as', { name: server.userName })} · ${list?.error ? t('tables.server.listFailed') : tables}`;
        } else if (server.phase === 'signingIn') {
          detail = t('tables.server.signingIn');
        } else {
          detail = t('tables.server.signedOut');
          why = server.error ?? undefined;
        }
        return (
          <li key={server.id} className={styles.serverChip} title={why}>
            <span className={styles.serverDot} data-state={state} aria-hidden="true" />
            <span className={styles.serverChipName}>{server.label}</span>
            <span className={styles.serverChipDetail}>{detail}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** A table in the list; `server` names the server it is on, when the player is signed in to several. */
export function TableRow({ table, server, children }: { table: TableView; server?: string; children?: React.ReactNode }) {
  // the server names the controller first, then the other seated players, whom the seats list already
  const host = (table.controllerName ?? '').split(', ')[0];
  const meta = `${table.gameType} · ${(table.deckType ?? '').replace(/^Constructed - /, '')} · hosted by ${host}`;
  return (
    <article className={styles.row}>
      <h3 className={styles.tableName} title={table.tableName}>
        {table.passworded && <Lock size={14} aria-label="Password required" />}
        <span className={styles.tableNameText}>{table.tableName}</span>
      </h3>
      <span className={styles.state}>{STATE_LABEL[table.tableState ?? ''] ?? table.tableStateText}</span>
      <p className={styles.tableMeta} title={server ? `${server} · ${meta}` : meta}>
        {server && <span className={styles.serverBadge}>{server}</span>}
        <span className={styles.tableMetaText}>{meta}</span>
      </p>
      <ul className={styles.seats} aria-label="Seats">
        {(table.seats ?? []).map((seat, index) => (
          <li key={index} className={seat.playerName ? styles.seatTaken : styles.seatOpen} title={seat.playerName || 'Open seat'}>
            {seat.playerType && seat.playerType !== 'HUMAN' ? <Bot size={14} aria-hidden="true" /> : <UserRound size={14} aria-hidden="true" />}
            <span className={styles.seatName}>{seat.playerName || 'Open'}</span>
          </li>
        ))}
      </ul>
      <div className={styles.rowActions}>{children}</div>
    </article>
  );
}

function MyTable({ entry, server: badge }: { entry: ServerTable; server?: string }) {
  const { server, table } = entry;
  const { roomId, userName } = server;
  const api = apiOn(server.id);
  const [chatOpen, setChatOpen] = useState(false);
  // the server lists the controller first, then the other seated players: "host, guest"
  const isOwner = (table.controllerName ?? '').split(', ')[0] === userName;
  const ready = table.tableState === 'READY_TO_START';
  const copyInvite = () => {
    if (!table.tableId) return;
    const link = inviteLink(PUBLIC_ORIGIN, table.tableId);
    navigator.clipboard.writeText(link)
      .then(() => notify('Invite link copied', table.passworded ? 'Send it to a friend, with the table password.' : 'Send it to a friend: it opens this table.'))
      .catch(() => notify('Invite link', link));
  };
  return (
    <>
      <TableRow table={table} server={badge}>
        {table.tableState === 'WAITING' && (
          <Button size="sm" variant="quiet" icon={<Link2 size={16} />} onClick={copyInvite}>Invite</Button>
        )}
        <IconButton label={chatOpen ? 'Hide table chat' : 'Table chat'} icon={<MessageSquare size={16} />} pressed={chatOpen} onClick={() => setChatOpen(!chatOpen)} />
        {isOwner && table.tableState !== 'DUELING' && (
          <>
            <Button size="sm" variant="quiet" onClick={() => roomId && table.tableId && void api.tableRemove(roomId, table.tableId).finally(refreshTables)}>Close</Button>
            <Button size="sm" variant={ready ? 'decision' : 'print'} disabled={!ready} onClick={() => roomId && table.tableId && void api.matchStart(roomId, table.tableId)}>
              Start
            </Button>
          </>
        )}
        {!isOwner && table.tableState === 'WAITING' && (
          <Button size="sm" variant="quiet" onClick={() => roomId && table.tableId && void api.roomLeaveTableOrTournament(roomId, table.tableId).finally(refreshTables)}>Leave</Button>
        )}
      </TableRow>
      {chatOpen && table.tableId && <TableChat serverId={server.id} tableId={table.tableId} userName={userName} />}
    </>
  );
}

/** The chat of a table you sit at: talk to the others while seats fill. */
function TableChat({ serverId, tableId, userName }: { serverId: string; tableId: string; userName: string }) {
  const chat = useChatRoom(tableId, (id) => apiOn(serverId).chatFindByTable(id), userName);
  return (
    <div className={styles.tableChat}>
      <ChatPanel label="Table chat" lines={chat.lines} ready={chat.ready} myName={userName} onSend={chat.send} empty="Say hi to the table. /help lists commands." />
    </div>
  );
}

function HostDialog({ open, onOpenChange, deckId }: { open: boolean; onOpenChange(open: boolean): void; deckId: string | null }) {
  const t = useT();
  const servers = useSession(useShallow(signedInServers));
  const [serverId, setServerId] = useState<string | null>(null);
  const server = servers.find((each) => each.id === serverId) ?? servers[0];
  const { data: serverState } = useServerState(server?.id);
  const roomId = server?.roomId ?? null;
  const userName = server?.userName ?? '';
  const loadForPlay = useDecks((state) => state.loadForPlay);
  const loadList = useDecks((state) => state.loadList);
  const [name, setName] = useState('');
  const [deckType, setDeckType] = useState(FREEFORM);
  const [gameType, setGameType] = useState('Two Player Duel');
  const [seats, setSeats] = useState(2);
  const [wins, setWins] = useState(2);
  const [aiSeats, setAiSeats] = useState(0);
  const [aiSetup, setAiSetup] = useState<AiSeat[]>([]);
  const roster = useDeckRoster();
  const [password, setPassword] = useState('');
  const [advanced, setAdvanced] = useState<TableAdvanced>(DEFAULT_ADVANCED);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // the table takes the format of the deck you join with
  useEffect(() => {
    if (!open || !deckId) return;
    let cancelled = false;
    void loadList(deckId).then((deck) => {
      if (!cancelled && deck.format) setDeckType(deck.format);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, deckId, loadList]);

  const allTypes = useMemo(() => serverState?.gameTypes ?? [], [serverState]);
  const gameTypes = useMemo(() => gameTypesFor(deckType, allTypes.map((item) => item.name!).filter(Boolean)), [deckType, allTypes]);
  const chosenGame = gameTypes.includes(gameType) ? gameType : gameTypes[0] ?? gameType;
  const type = allTypes.find((item) => item.name === chosenGame);
  const minSeats = type?.minPlayers ?? 2;
  const maxSeats = Math.min(type?.maxPlayers ?? 2, 6);
  const seatCount = Math.min(maxSeats, Math.max(minSeats, seats));
  const commander = isCommanderFormat(deckType);
  const menu = formatMenu(serverState?.deckTypes ?? []);
  const listed = menu.some((group) => group.types.includes(deckType));
  const ais = gameAis(serverState?.playerTypes);
  const aiCount = ais.length > 0 ? Math.min(aiSeats, seatCount - 1) : 0;
  const ai = aiSeatsFor(aiCount, aiSetup, ais);
  const changeAi = (index: number, patch: Partial<AiSeat>) => setAiSetup(() => {
    const next = aiSeatsFor(Math.max(aiSetup.length, index + 1), aiSetup, ais);
    next[index] = { ...next[index], ...patch };
    return next;
  });

  async function host() {
    if (!server || !roomId || !deckId) return;
    const api = apiOn(server.id);
    setBusy(true);
    setError(null);
    try {
      const { deck } = await loadForPlay(deckId);
      const wire = toWire(deck);
      await requireLegal(server.id, deckType, wire);
      // the AI brings the deck picked for it, else the format's own decks, or starter decks of the right kind. The
      // server removes the table when its owner seats an illegal deck, so a deck the format doesn't allow gives way to
      // a copy of yours first.
      const picked = aiCount === 0 ? [] : await (await import('../stores/aiDecks')).aiDecks(
        ai.map((seat) => (seat.deck === MIRROR_DECK ? null : seat.deck)), aiCount, commander, { format: deckType, own: deckId },
      ).catch(() => []);
      const rivals = await Promise.all(ai.map(async (seat, index) => {
        if (seat.deck === MIRROR_DECK || !picked[index]) return wire;
        const rival = toWire(picked[index]);
        return await mayPlay(server.id, deckType, rival) ? rival : wire;
      }));
      // the pictures download while the table fills, so the first hand lands with its art
      warmDeck(deck);
      rivals.forEach(warmDeck);
      const playerTypes = Array.from({ length: seatCount }, (_, index) => (index > 0 && index <= aiCount ? ai[index - 1].type : 'HUMAN'));
      const table = await api.roomCreateTable(roomId, matchOptions({
        name: name.trim() || `${userName}'s table`,
        gameType: chosenGame,
        deckType,
        // a free-for-all is one game
        winsNeeded: seatCount > 2 ? 1 : wins,
        password,
        playerTypes,
        advanced,
      }));
      if (!table?.tableId) throw new Error('The server did not create the table.');
      if (!await api.roomJoinTable(roomId, table.tableId, userName, 'HUMAN', 1, wire, password)) {
        throw new Error('The server did not accept your seat.');
      }
      for (const [index, rival] of rivals.entries()) {
        const seat = ai[index];
        if (!await api.roomJoinTable(roomId, table.tableId, `AI ${index + 1}`, seat.type, seat.skill, rival, password)) {
          throw new Error('The server did not accept an AI seat.');
        }
      }
      refreshTables();
      onOpenChange(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Host a table"
      description={t('tables.host.description', { server: server?.label ?? '' })}
      width="lg"
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="decision" busy={busy} disabled={!deckId} onClick={() => void host()}>Host</Button>
        </>
      }
    >
      <div className={styles.form}>
        {servers.length > 1 ? (
          <div className={styles.pair}>
            <label className={styles.selectField}>
              <span>{t('tables.host.server')}</span>
              <select value={server?.id} onChange={(event) => setServerId(event.target.value)}>
                {servers.map((each) => <option key={each.id} value={each.id}>{each.label}</option>)}
              </select>
            </label>
            <Field label="Table name" value={name} placeholder={`${userName}'s table`} onChange={(event) => setName(event.target.value)} />
          </div>
        ) : (
          <Field label="Table name" value={name} placeholder={`${userName}'s table`} onChange={(event) => setName(event.target.value)} />
        )}
        <div className={styles.pair}>
          <label className={styles.selectField}>
            <span>Format</span>
            <select value={deckType} onChange={(event) => setDeckType(event.target.value)}>
              {!listed && <option value={deckType}>{formatRules(deckType).label}</option>}
              {menu.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.types.map((item) => <option key={item} value={item}>{formatRules(item).label}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className={styles.selectField}>
            <span>Game</span>
            <select value={chosenGame} onChange={(event) => setGameType(event.target.value)}>
              {gameTypes.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>
        <div className={styles.pair}>
          {maxSeats > 2 ? (
            <label className={styles.selectField}>
              <span>Players</span>
              <select value={seatCount} onChange={(event) => setSeats(Number(event.target.value))}>
                {Array.from({ length: maxSeats - minSeats + 1 }, (_, index) => minSeats + index).map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
          ) : (
            <label className={styles.selectField}>
              <span>Games to win</span>
              <select value={wins} onChange={(event) => setWins(Number(event.target.value))}>
                <option value={1}>1 (single game)</option>
                <option value={2}>2 (best of three)</option>
                <option value={3}>3 (best of five)</option>
              </select>
            </label>
          )}
          {ais.length > 0 || !serverState ? (
            <label className={styles.selectField}>
              <span>AI players</span>
              <select value={aiCount} onChange={(event) => setAiSeats(Number(event.target.value))}>
                {Array.from({ length: seatCount }, (_, index) => <option key={index} value={index}>{index === 0 ? 'None' : index}</option>)}
              </select>
            </label>
          ) : (
            <p className={styles.aiHint}>{t('tables.ai.none')}</p>
          )}
        </div>
        {aiCount > 0 && <AiSeatFields seats={ai} ais={ais} decks={roster} onChange={changeAi} />}
        <Field label="Password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} hint="Leave empty for an open table." />
        <TableAdvancedFields
          value={advanced}
          onChange={(patch) => setAdvanced((current) => ({ ...current, ...patch }))}
          multiplayer={seatCount > 2}
          commander={commander}
        />
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
