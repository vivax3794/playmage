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
  controllerName: 'host',
  seats: [],
} as unknown as TableView;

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
    expect(screen.getByText('Two Player Duel · Modern · host').getAttribute('title')).toBe('Two Player Duel · Modern · host');
  });
});

describe('TablesScreen', () => {
  function show(servers: ServerSession[], tables: Record<string, TableView[]>) {
    useDecks.setState({ loaded: true });
    useSession.setState({ phase: 'signedIn', connection: 'closed', servers, defaultServer: servers[0].id });
    for (const each of servers) queryClient.setQueryData(tablesKey(each), tables[each.id] ?? []);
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

  test('one server needs no marks', () => {
    show([server('beta', 'alice')], { beta: [duel('t-beta', 'Beta duel')] });
    expect(screen.queryByText('beta server')).toBeNull();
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
