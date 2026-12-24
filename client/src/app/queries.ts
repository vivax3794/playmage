import { QueryClient, useQueries, useQuery } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import type { TableView } from '../protocol/generated/views';
import { apiOn } from './connection';
import { signedInServers, useSession, type ServerSession } from './stores/session';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 2_000,
    },
  },
});

/** Game types, formats, tournament types and AI player types offered by a server; the default server without one. */
export function useServerState(serverId?: string | null) {
  const signedIn = useSession((state) => state.phase === 'signedIn');
  const fallback = useSession((state) => state.defaultServer);
  const server = serverId ?? fallback;
  return useQuery({
    queryKey: ['serverState', server],
    queryFn: () => apiOn(server!).getServerState(),
    enabled: signedIn && server !== null,
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

/** The server rebuilds its table list every 2 seconds: a table asked for sooner after a change may not show it yet. */
export const TABLE_LIST_PERIOD_MS = 2_000;

/** A table of ours that is still filling: its host waits on a guest to sit down, and its Start on that. */
export function fillingTableOf(tables: readonly TableView[] | undefined, userName: string): boolean {
  return !!tables?.some((table) => (table.tableState === 'WAITING' || table.tableState === 'READY_TO_START')
    && table.seats?.some((seat) => seat.playerName === userName));
}

/** A table, with the server it is on. */
export interface ServerTable {
  server: ServerSession;
  table: TableView;
}

/** A server's table list at a glance: its count once read, and the last error reading it. */
export interface TableList {
  serverId: string;
  count: number | null;
  error: string | null;
}

/** The query key of a server's table list: its id at 1. */
export function tablesKey(server: Pick<ServerSession, 'id' | 'roomId'>): [string, string, string | null] {
  return ['tables', server.id, server.roomId];
}

/**
 * Open and running tables of every signed-in server's main room, refreshed while shown. While one of ours fills,
 * its server's list refreshes twice as often, in a background tab too, so the host's Start is ready as soon as the
 * guest sits.
 */
export function useTables() {
  const servers = useSession(useShallow(signedInServers));
  const connected = useSession((state) => state.connection === 'open');
  return useQueries({
    queries: servers.map((server) => {
      // read at render: the query re-renders this hook whenever its data changes
      const filling = fillingTableOf(queryClient.getQueryData<TableView[]>(tablesKey(server)), server.userName);
      return {
        queryKey: tablesKey(server),
        queryFn: () => apiOn(server.id).roomGetAllTables(server.roomId!),
        enabled: !!server.roomId && connected,
        refetchInterval: !connected ? false : filling ? TABLE_LIST_PERIOD_MS : 4_000,
        refetchIntervalInBackground: filling,
      };
    }),
    combine: (results) => ({
      data: results.flatMap((result, index) => (result.data ?? []).map((table): ServerTable => ({ server: servers[index], table }))),
      /** each signed-in server's list: how many tables, or why it couldn't be read */
      lists: results.map((result, index): TableList => ({
        serverId: servers[index].id,
        count: result.data?.length ?? null,
        error: result.error ? result.error.message : null,
      })),
      isLoading: results.some((result) => result.isLoading),
      /** when the oldest of the lists was fetched */
      dataUpdatedAt: Math.min(...results.map((result) => result.dataUpdatedAt)),
    }),
  });
}

/** After changing tables: ask now, and again once the server's list has caught up with the change. */
export function refreshTables(): void {
  void queryClient.invalidateQueries({ queryKey: ['tables'] });
  setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['tables'] }), TABLE_LIST_PERIOD_MS + 500);
}

/** What this server offers (accounts, deck sync, Career), its notice and planned maintenance; asked every minute, so news shows up. */
export function useServerInfo() {
  const signedIn = useSession((state) => state.phase === 'signedIn');
  const server = useSession((state) => state.defaultServer);
  return useQuery({
    queryKey: ['serverInfo', server],
    queryFn: () => apiOn(server!).serverInfo().catch(() => null),
    enabled: signedIn && server !== null,
    staleTime: 5 * 60_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}
