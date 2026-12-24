import { describe, expect, it, vi } from 'vitest';
import type { ServerSession } from '../stores/session';

const deck = { name: 'Elves', cards: [{ cardName: 'Llanowar Elves', setCode: 'M19', cardNumber: '314', amount: 4 }], sideboard: [] };
const warmDeck = vi.fn();
const roomJoinTable = vi.fn<(...args: unknown[]) => Promise<boolean>>(async () => true);
const apiOn = vi.fn<(server: string) => { roomJoinTable: typeof roomJoinTable }>(() => ({ roomJoinTable }));

vi.mock('../connection', () => ({ apiOn: (server: string) => apiOn(server) }));
vi.mock('../queries', () => ({ refreshTables: vi.fn() }));
vi.mock('../stores/decks', () => ({ useDecks: { getState: () => ({ loadForPlay: async () => ({ deck, id: 'd1' }) }) } }));
vi.mock('../ui/imageCache', () => ({ warmDeck: (value: unknown) => warmDeck(value) }));

const server = { id: 'beta', label: 'Beta', roomId: 'room-b', userName: 'me-on-beta' } as ServerSession;

describe('joinTable', () => {
  it('warms the deck before taking the seat', async () => {
    const { joinTable } = await import('./joinTable');
    await joinTable({ server, table: { tableId: 't1' } }, 'd1');
    expect(warmDeck).toHaveBeenCalledWith(deck);
    expect(warmDeck.mock.invocationCallOrder[0]).toBeLessThan(roomJoinTable.mock.invocationCallOrder[0]);
  });

  it("sits down on the table's own server, in its room and under the name used there", async () => {
    const { joinTable } = await import('./joinTable');
    await joinTable({ server, table: { tableId: 't2' } }, 'd1', 'secret');
    expect(apiOn).toHaveBeenLastCalledWith('beta');
    expect(roomJoinTable).toHaveBeenLastCalledWith('room-b', 't2', 'me-on-beta', 'HUMAN', 1, expect.anything(), 'secret');
  });
});
