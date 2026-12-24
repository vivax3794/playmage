import { useQueries } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { MatchView } from '../../protocol/generated/views';
import { formatRules } from '../../core/decks/formats';
import { matchPlayers, matchWinner } from '../../core/history/matchRecord';
import { apiOn } from '../connection';
import { signedInServers, useSession, type ServerSession } from '../stores/session';
import { Zone } from '../ui/Zone';
import styles from './HistoryScreen.module.css';

function Players({ names }: { names: readonly string[] }) {
  return <span className={styles.players}>{names.join(' vs ')}</span>;
}

function when(time: number | undefined): string {
  return time ? new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

interface ServerMatch {
  server: ServerSession;
  match: MatchView;
}

/** Matches that finished on the signed-in servers since each last started. */
export function HistoryScreen() {
  const servers = useSession(useShallow(signedInServers));
  const connected = useSession((state) => state.connection === 'open');
  const [mineOnly, setMineOnly] = useState(true);

  const matches = useQueries({
    queries: servers.map((server) => ({
      queryKey: ['finishedMatches', server.id, server.roomId],
      queryFn: () => apiOn(server.id).roomGetFinishedMatches(server.roomId!),
      enabled: !!server.roomId && connected,
      refetchInterval: 30_000,
    })),
    combine: (results) => ({
      data: results.flatMap((result, index) => (result.data ?? []).map((match): ServerMatch => ({ server: servers[index], match }))),
      isPending: results.some((result) => result.isPending),
    }),
  });
  const shownMatches = useMemo(
    () => [...matches.data]
      .filter(({ server, match }) => !mineOnly || matchPlayers(match.players).includes(server.userName))
      .sort((a, b) => (b.match.endTime ?? 0) - (a.match.endTime ?? 0)),
    [matches.data, mineOnly],
  );
  const several = servers.length > 1;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>History</h1>
        <div className={styles.filter} role="radiogroup" aria-label="Show">
          <button type="button" role="radio" aria-checked={mineOnly} onClick={() => setMineOnly(true)}>Mine</button>
          <button type="button" role="radio" aria-checked={!mineOnly} onClick={() => setMineOnly(false)}>Everyone</button>
        </div>
      </header>
      <div className={styles.columns}>
        <Zone label="Finished matches" className={styles.zone}>
          {matches.isPending && <p className={styles.empty}>Loading…</p>}
          {!matches.isPending && shownMatches.length === 0 && (
            <p className={styles.empty}>
              {mineOnly ? 'No finished matches of yours since the server last started.' : 'No matches have finished since the server last started.'}
            </p>
          )}
          <ul className={styles.list}>
            {shownMatches.map(({ server, match }) => (
              <MatchRow key={`${server.id}:${match.matchId}`} match={match} me={server.userName} server={several ? server.label : undefined} />
            ))}
          </ul>
        </Zone>
      </div>
    </div>
  );
}

function MatchRow({ match, me, server }: { match: MatchView; me: string; server?: string }) {
  const won = matchWinner(match.result) === me;
  const players = matchPlayers(match.players);
  return (
    <li className={styles.row}>
      <div className={styles.main}>
        <p className={styles.name}>
          {won && <Trophy size={14} className={styles.trophy} aria-label="You won" />}
          {players.length > 0 ? <Players names={players} /> : match.matchName}
        </p>
        <p className={styles.meta}>
          {[server, formatRules(match.deckType ?? '').label, match.gameType, match.rated ? 'Rated' : '', when(match.endTime)].filter(Boolean).join(' · ')}
        </p>
        {match.result && <p className={styles.result}>{match.result}</p>}
      </div>
    </li>
  );
}
