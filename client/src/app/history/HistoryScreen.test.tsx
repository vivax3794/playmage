// @vitest-environment happy-dom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { MatchView } from '../../protocol/generated/views';
import { apiOn } from '../connection';
import { queryClient } from '../queries';
import { useSession } from '../stores/session';
import { HistoryScreen } from './HistoryScreen';

const session = (id: string, userName: string) => (
  { id, label: `${id}.example`, phase: 'signedIn', userName, roomId: `${id}-room`, error: null, expired: false, signedInElsewhere: false } as const
);

const match = (matchId: string, players: string, endTime: number): MatchView => (
  { matchId, players, endTime, deckType: 'Constructed - Modern', gameType: 'Two Player Duel', result: '' } as unknown as MatchView
);

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
});

describe('HistoryScreen', () => {
  test("merges every server's finished matches, newest first, each yours by the name used on its server", async () => {
    vi.spyOn(apiOn('beta'), 'roomGetFinishedMatches').mockResolvedValue([match('m1', 'alice, bob', 1000), match('m2', 'carol, dave', 3000)]);
    vi.spyOn(apiOn('ymage'), 'roomGetFinishedMatches').mockResolvedValue([match('m3', 'al, erin', 2000)]);
    useSession.setState({ phase: 'signedIn', connection: 'open', servers: [session('beta', 'alice'), session('ymage', 'al')] });
    render(
      <QueryClientProvider client={queryClient}>
        <HistoryScreen />
      </QueryClientProvider>,
    );

    await screen.findByText('al vs erin');
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent ?? '');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('al vs erin');
    expect(rows[0]).toContain('ymage.example');
    expect(rows[1]).toContain('alice vs bob');
    expect(rows[1]).toContain('beta.example');
  });
});
