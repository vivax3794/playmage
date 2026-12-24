// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { api } from '../connection';
import { queryClient } from '../queries';
import { useDecks } from './decks';
import { MIRROR_OPPONENT_ID } from './opponentSource';
import { usePlay } from './play';
import { useSession } from './session';

const deck = { name: 'Forests', format: 'Constructed - Freeform', cards: [{ cardName: 'Forest', amount: 60 }], sideboard: [] };

function server(playerTypes: string[]) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
  useSession.setState({ roomId: 'room', userName: 'me', defaultServer: '' });
  queryClient.setQueryData(['serverState', ''], { playerTypes });
  vi.spyOn(useDecks.getState(), 'loadForPlay').mockResolvedValue({ deck, id: 'mine' });
  vi.spyOn(api, 'getGameTypes').mockResolvedValue([{ name: 'Two Player Duel', minPlayers: 2, maxPlayers: 2 }]);
  const create = vi.spyOn(api, 'roomCreateTable').mockResolvedValue({ tableId: 'table' } as never);
  const join = vi.spyOn(api, 'roomJoinTable').mockResolvedValue(true);
  vi.spyOn(api, 'matchStart').mockResolvedValue(true);
  return { create, join };
}

describe('playVsAi seats', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
  });

  test('an AI type the server lacks seats the standard AI, at the table and on joining', async () => {
    const { create, join } = server(['HUMAN', 'COMPUTER_MAD']);
    usePlay.setState({ aiOptions: { ...usePlay.getState().aiOptions, aiType: 'COMPUTER_MONTE_CARLO', rules: 'casual', opponents: 1, opponentDeckId: MIRROR_OPPONENT_ID, podDeckIds: [] } });

    await usePlay.getState().playVsAi('mine');

    expect(usePlay.getState().error).toBeNull();
    expect(create.mock.calls[0][1].playerTypes).toEqual(['HUMAN', 'COMPUTER_MAD']);
    const aiJoin = join.mock.calls.find((call) => call[2] !== 'me');
    expect(aiJoin?.[3]).toBe('COMPUTER_MAD');
  });
});
