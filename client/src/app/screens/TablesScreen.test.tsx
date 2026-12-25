// @vitest-environment happy-dom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { TableView } from '../../protocol/generated/views';
import { apiOn } from '../connection';
import { queryClient, tablesKey } from '../queries';
import { useDecks } from '../stores/decks';
import { useSession, type ServerSession } from '../stores/session';
import { TableRow, TablesScreen } from './TablesScreen';

const table = {
  tableName: 'Quick best of one (testing some custom client work, so miiiiiight have issues.)',
  gameType: 'Two Player Duel',
  deckType: 'Constructed - Modern',
  controllerName: 'host, guest',
  seats: [{ playerName: 'host' }, { playerName: 'guest' }],
} as unknown as TableView;
const DETAILS = 'Two Player Duel · Modern · hosted by host';

const server = (id: string, userName: string): ServerSession => ({
  id, label: `${id} server`, phase: 'signedIn', userName, roomId: `${id}-room`, error: null, expired: false, signedInElsewhere: false,
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
});

describe('TableRow', () => {
  test('shows the whole name and details on hover', () => {
    render(<TableRow table={table} />);
    expect(screen.getByRole('heading').getAttribute('title')).toBe(table.tableName);
    expect(screen.getByText(DETAILS).closest('p')!.getAttribute('title')).toBe(DETAILS);
  });

  test('names only the host in the details: the seats list the players', () => {
    render(<TableRow table={table} />);
    expect(screen.getByText(DETAILS).textContent).not.toContain('guest');
    expect(within(screen.getByRole('list', { name: 'Seats' })).getByText('guest')).toBeTruthy();
  });

  test('puts the server with the details', () => {
    render(<TableRow table={table} server="beta" />);
    const details = screen.getByText(DETAILS).closest('p')!;
    expect(within(details).getByText('beta')).toBeTruthy();
    expect(details.getAttribute('title')).toBe(`beta · ${DETAILS}`);
  });
});

describe('TablesScreen', () => {
  function show(servers: ServerSession[], tables: Record<string, TableView[]>, connection: 'open' | 'closed' = 'closed') {
    useDecks.setState({ loaded: true });
    useSession.setState({ phase: 'signedIn', connection, servers, defaultServer: servers[0].id });
    for (const each of servers) if (tables[each.id]) queryClient.setQueryData(tablesKey(each), tables[each.id]);
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TablesScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  const duel = (tableId: string, tableName: string, overrides: Partial<TableView> = {}): TableView => ({
    tableId, tableName, gameType: 'Two Player Duel', deckType: 'Constructed - Modern', controllerName: 'host', tableState: 'WAITING',
    seats: [{ playerName: 'host' }, { playerName: '' }], ...overrides,
  } as TableView);

  test("lists every server's tables, each marked with its server", () => {
    show([server('beta', 'alice'), server('ymage', 'al')], {
      beta: [duel('t-beta', 'Beta duel')],
      ymage: [duel('t-ymage', 'Ymage duel')],
    });
    const beta = screen.getByText('Beta duel').closest('article')!;
    const ymage = screen.getByText('Ymage duel').closest('article')!;
    expect(within(beta).getByText('beta server')).toBeTruthy();
    expect(within(ymage).getByText('ymage server')).toBeTruthy();
  });

  test('a line of servers says how each one is doing', async () => {
    vi.spyOn(apiOn('beta'), 'roomGetAllTables').mockResolvedValue([duel('t1', 'One'), duel('t2', 'Two')]);
    vi.spyOn(apiOn('ymage'), 'roomGetAllTables').mockRejectedValue(new Error('ymage closed the connection'));
    const out = { ...server('xdhs', 'alice'), phase: 'signedOut' as const, roomId: null, error: 'The server refused the name.' };
    show([server('beta', 'alice'), server('ymage', 'al'), out], {}, 'open');

    const line = screen.getByRole('list', { name: 'Servers' });
    expect(await within(line).findByText('as alice · 2 tables')).toBeTruthy();
    const ymage = (await within(line).findByText('as al · Can\'t list tables', undefined, { timeout: 4000 })).closest('li')!;
    expect(ymage.getAttribute('title')).toBe('ymage closed the connection');
    const xdhs = within(line).getByText('Signed out').closest('li')!;
    expect(xdhs.getAttribute('title')).toBe('The server refused the name.');
  });

  test("Host a table hosts on the chosen server, in its room and under the name used there", async () => {
    const deck = { name: 'Forests', format: 'Constructed - Freeform', cards: [{ cardName: 'Forest', amount: 60 }], sideboard: [] };
    vi.spyOn(useDecks.getState(), 'loadForPlay').mockResolvedValue({ deck, id: 'starter:test' });
    vi.spyOn(useDecks.getState(), 'loadList').mockResolvedValue(deck as never);
    const ymage = apiOn('ymage');
    vi.spyOn(apiOn('beta'), 'getServerState').mockResolvedValue({ gameTypes: [], deckTypes: [] } as never);
    vi.spyOn(ymage, 'getServerState').mockResolvedValue({ gameTypes: [{ name: 'Two Player Duel', minPlayers: 2, maxPlayers: 2 }], deckTypes: ['Constructed - Freeform'] } as never);
    const create = vi.spyOn(ymage, 'roomCreateTable').mockResolvedValue({ tableId: 't-new' } as never);
    const join = vi.spyOn(ymage, 'roomJoinTable').mockResolvedValue(true);
    useDecks.setState({ saved: [], starters: [{ file: 'test', name: 'Forests', cards: 60, cover: { name: 'Forest', setCode: 'M21', cardNumber: '274' } }] });
    show([server('beta', 'alice'), server('ymage', 'al')], { beta: [], ymage: [] }, 'open');

    fireEvent.click(screen.getByRole('button', { name: 'Host a table' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Players on beta server see it under Open tables.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Server'), { target: { value: 'ymage' } });
    expect(within(dialog).getByText('Players on ymage server see it under Open tables.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Host' }));

    await vi.waitFor(() => expect(join).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith('ymage-room', expect.objectContaining({ name: "al's table" }));
    expect(join).toHaveBeenCalledWith('ymage-room', 't-new', 'al', 'HUMAN', 1, expect.anything(), '');
  });

  test("Host a table checks the deck on the chosen server before making the table, and an AI's illegal deck gives way to yours", async () => {
    const deck = { name: 'Forests', format: 'Constructed - Freeform', cards: [{ cardName: 'Forest', amount: 60 }], sideboard: [] };
    vi.spyOn(useDecks.getState(), 'loadForPlay').mockResolvedValue({ deck, id: 'starter:test' });
    vi.spyOn(useDecks.getState(), 'loadList').mockResolvedValue(deck as never);
    const beta = apiOn('beta');
    vi.spyOn(beta, 'getServerState').mockResolvedValue({
      gameTypes: [{ name: 'Two Player Duel', minPlayers: 2, maxPlayers: 2 }], deckTypes: ['Constructed - Freeform'],
      playerTypes: ['HUMAN', 'COMPUTER_MAD'],
    } as never);
    const validate = vi.spyOn(beta, 'deckValidate').mockResolvedValue({
      valid: false, errors: [{ group: 'Deck', message: 'Must contain at least 60 cards: has only 59 cards' }],
    } as never);
    const create = vi.spyOn(beta, 'roomCreateTable').mockResolvedValue({ tableId: 't-new' } as never);
    const join = vi.spyOn(beta, 'roomJoinTable').mockResolvedValue(true);
    useDecks.setState({ saved: [], starters: [{ file: 'test', name: 'Forests', cards: 60, cover: { name: 'Forest', setCode: 'M21', cardNumber: '274' } }] });
    show([server('beta', 'alice')], { beta: [] }, 'open');

    fireEvent.click(screen.getByRole('button', { name: 'Host a table' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Host' }));
    expect(await within(dialog).findByText(/Forests isn’t legal in .* on this server\. Deck: Must contain at least 60 cards/)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    const rival = { name: 'Rival', format: 'Constructed - Freeform', cards: [{ cardName: 'Island', amount: 60 }], sideboard: [] };
    vi.spyOn(await import('../stores/aiDecks'), 'aiDecks').mockResolvedValue([rival]);
    validate.mockImplementation(async (_type, wire) => ({ valid: wire.name !== 'Rival', errors: [] }) as never);
    fireEvent.change(within(dialog).getByLabelText('AI players'), { target: { value: '1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Host' }));
    await vi.waitFor(() => expect(join).toHaveBeenCalledTimes(2));
    expect(join.mock.calls[1][2]).toBe('AI 1');
    expect((join.mock.calls[1][5] as { name: string }).name).toBe('Forests');
  });

  test('each AI seat sits with its own skill, deck and AI, among those the server offers', async () => {
    const deck = { name: 'Forests', format: 'Variant Magic - Freeform Commander', cards: [{ cardName: 'Forest', amount: 99 }], sideboard: [{ cardName: 'Omnath', amount: 1 }] };
    vi.spyOn(useDecks.getState(), 'loadForPlay').mockResolvedValue({ deck, id: 'starter:test' });
    vi.spyOn(useDecks.getState(), 'loadList').mockResolvedValue(deck as never);
    const beta = apiOn('beta');
    vi.spyOn(beta, 'getServerState').mockResolvedValue({
      gameTypes: [{ name: 'Freeform Commander Free For All', minPlayers: 2, maxPlayers: 4 }],
      deckTypes: ['Variant Magic - Freeform Commander'],
      playerTypes: ['HUMAN', 'COMPUTER_MAD', 'COMPUTER_MONTE_CARLO', 'COMPUTER_DRAFT_BOT'],
    } as never);
    vi.spyOn(beta, 'deckValidate').mockResolvedValue({ valid: true, errors: [] } as never);
    vi.spyOn(beta, 'roomCreateTable').mockResolvedValue({ tableId: 't-new' } as never);
    const join = vi.spyOn(beta, 'roomJoinTable').mockResolvedValue(true);
    const rival = { name: 'Rival', format: 'Variant Magic - Freeform Commander', cards: [{ cardName: 'Island', amount: 99 }], sideboard: [{ cardName: 'Urza', amount: 1 }] };
    const aiDecks = vi.spyOn(await import('../stores/aiDecks'), 'aiDecks').mockResolvedValue([rival, rival]);
    useDecks.setState({ saved: [], starters: [{ file: 'test', name: 'Forests', cards: 100, cover: { name: 'Forest', setCode: 'M21', cardNumber: '274' } }] });
    show([server('beta', 'alice')], { beta: [] }, 'open');

    fireEvent.click(screen.getByRole('button', { name: 'Host a table' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(await within(dialog).findByLabelText('Players'), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByLabelText('AI players'), { target: { value: '2' } });
    fireEvent.change(within(dialog).getByLabelText('AI 1’s skill'), { target: { value: '9' } });
    fireEvent.change(within(dialog).getByLabelText('Which AI plays AI 2'), { target: { value: 'COMPUTER_MONTE_CARLO' } });
    fireEvent.change(within(dialog).getByLabelText('AI 2’s deck'), { target: { value: 'mirror' } });
    expect(within(within(dialog).getByLabelText('Which AI plays AI 1')).queryByText(/draft/i)).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Host' }));

    await vi.waitFor(() => expect(join).toHaveBeenCalledTimes(3));
    expect(aiDecks).toHaveBeenCalledWith([null, null], 2, true, expect.objectContaining({ own: 'starter:test' }));
    expect(join.mock.calls[1].slice(2, 5)).toEqual(['AI 1', 'COMPUTER_MAD', 9]);
    expect((join.mock.calls[1][5] as { name: string }).name).toBe('Rival');
    expect(join.mock.calls[2].slice(2, 5)).toEqual(['AI 2', 'COMPUTER_MONTE_CARLO', 4]);
    expect((join.mock.calls[2][5] as { name: string }).name).toBe('Forests');
  });

  test('a server without AI players offers no AI seats', async () => {
    vi.spyOn(useDecks.getState(), 'loadList').mockResolvedValue({ name: 'Forests', format: 'Constructed - Freeform', cards: [], sideboard: [] } as never);
    vi.spyOn(apiOn('beta'), 'getServerState').mockResolvedValue({
      gameTypes: [{ name: 'Two Player Duel', minPlayers: 2, maxPlayers: 2 }], deckTypes: ['Constructed - Freeform'], playerTypes: ['HUMAN'],
    } as never);
    useDecks.setState({ saved: [], starters: [{ file: 'test', name: 'Forests', cards: 60, cover: { name: 'Forest', setCode: 'M21', cardNumber: '274' } }] });
    show([server('beta', 'alice')], { beta: [] }, 'open');

    fireEvent.click(screen.getByRole('button', { name: 'Host a table' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('This server has no AI players.')).toBeTruthy();
    expect(within(dialog).queryByLabelText('AI players')).toBeNull();
  });

  test('one server needs no marks', () => {
    show([server('beta', 'alice')], { beta: [duel('t-beta', 'Beta duel')] });
    expect(within(screen.getByText('Beta duel').closest('article')!).queryByText('beta server')).toBeNull();
  });

  test("a table is yours by the name you use on its server, and watching asks that server's room", () => {
    const watch = vi.spyOn(apiOn('ymage'), 'roomWatchTable').mockResolvedValue(true);
    show([server('beta', 'alice'), server('ymage', 'al')], {
      beta: [duel('t-beta', 'Al on beta', { seats: [{ playerName: 'al' }, { playerName: '' }] })],
      ymage: [
        duel('t-mine', 'Al on ymage', { seats: [{ playerName: 'al' }, { playerName: '' }] }),
        duel('t-game', 'Running', { tableState: 'DUELING', spectatorsAllowed: true }),
      ],
    });
    const yours = screen.getByText('Your tables').parentElement!;
    expect(within(yours).getByText('Al on ymage')).toBeTruthy();
    expect(within(yours).queryByText('Al on beta')).toBeNull();

    fireEvent.click(within(screen.getByText('Running').closest('article')!).getByRole('button', { name: 'Watch' }));
    expect(watch).toHaveBeenCalledWith('ymage-room', 't-game');
  });
});
