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
