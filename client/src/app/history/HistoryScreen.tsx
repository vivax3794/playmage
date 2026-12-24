import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MatchView } from '../../protocol/generated/views';
import { formatRules } from '../../core/decks/formats';
import { matchPlayers, matchWinner } from '../../core/history/matchRecord';
import { api } from '../connection';
import { useSession } from '../stores/session';
import { Zone } from '../ui/Zone';
import styles from './HistoryScreen.module.css';

function Players({ names }: { names: readonly string[] }) {
  return <span className={styles.players}>{names.join(' vs ')}</span>;
}

function when(time: number | undefined): string {
  return time ? new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

/** Matches that finished on this server since it last started. */
export function HistoryScreen() {
  const roomId = useSession((state) => state.roomId);
  const me = useSession((state) => state.userName);
  const connected = useSession((state) => state.connection === 'open');
  const [mineOnly, setMineOnly] = useState(true);

  const matches = useQuery({
    queryKey: ['finishedMatches', roomId],
    queryFn: () => api.roomGetFinishedMatches(roomId!),
    enabled: !!roomId && connected,
    refetchInterval: 30_000,
  });
  const shownMatches = useMemo(
    () => [...(matches.data ?? [])]
      .filter((match) => !mineOnly || matchPlayers(match.players).includes(me))
      .sort((a, b) => (b.endTime ?? 0) - (a.endTime ?? 0)),
    [matches.data, mineOnly, me],
  );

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
            {shownMatches.map((match) => (
              <MatchRow key={match.matchId} match={match} me={me} />
            ))}
          </ul>
        </Zone>
      </div>
    </div>
  );
}

function MatchRow({ match, me }: { match: MatchView; me: string }) {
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
          {[formatRules(match.deckType ?? '').label, match.gameType, match.rated ? 'Rated' : '', when(match.endTime)].filter(Boolean).join(' · ')}
        </p>
        {match.result && <p className={styles.result}>{match.result}</p>}
      </div>
    </li>
  );
}
