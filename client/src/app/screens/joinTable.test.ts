import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckValidationResult } from '../../protocol/generated/views';
import type { ServerSession } from '../stores/session';

const deck = { name: 'Elves', cards: [{ cardName: 'Llanowar Elves', setCode: 'M19', cardNumber: '314', amount: 4 }], sideboard: [] };
const warmDeck = vi.fn();
const roomJoinTable = vi.fn<(...args: unknown[]) => Promise<boolean>>(async () => true);
const deckValidate = vi.fn<(...args: unknown[]) => Promise<DeckValidationResult>>(async () => ({ valid: true, errors: [] }));
const apiOn = vi.fn((server: string) => ({ server, roomJoinTable, deckValidate }));

vi.mock('../connection', () => ({ apiOn: (server: string) => apiOn(server) }));
vi.mock('../queries', () => ({ refreshTables: vi.fn() }));
vi.mock('../stores/decks', () => ({ useDecks: { getState: () => ({ loadForPlay: async () => ({ deck, id: 'd1' }) }) } }));
vi.mock('../ui/imageCache', () => ({ warmDeck: (value: unknown) => warmDeck(value) }));

const server = { id: 'beta', label: 'Beta', roomId: 'room-b', userName: 'me-on-beta' } as ServerSession;

beforeEach(() => {
  roomJoinTable.mockClear();
  deckValidate.mockClear();
});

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

  it("checks the deck in the table's format on its server, and stays out when it isn't legal", async () => {
    const { joinTable } = await import('./joinTable');
    deckValidate.mockResolvedValueOnce({
      valid: false,
      errors: [
        { group: 'Deck', message: 'Must contain at least 100 cards' },
        { group: 'Commander', message: 'Sideboard must contain only the commander(s)' },
        { group: 'Llanowar Elves', message: 'Too many: 4' },
        { group: 'Forest', message: 'Not a commander card' },
      ],
    });
    const joining = joinTable({ server, table: { tableId: 't3', deckType: 'Variant Magic - Commander' } }, 'd1');
    await expect(joining).rejects.toThrow(
      'Elves isn’t legal in Commander on this server. Deck: Must contain at least 100 cards · Commander: Sideboard must '
        + 'contain only the commander(s) · Llanowar Elves: Too many: 4 And 1 more problem.',
    );
    expect(deckValidate).toHaveBeenCalledWith('Variant Magic - Commander', expect.objectContaining({ name: 'Elves' }));
    expect(roomJoinTable).not.toHaveBeenCalled();
  });

  it("leaves the seat to the server when it can't check the deck", async () => {
    const { joinTable } = await import('./joinTable');
    deckValidate.mockRejectedValueOnce(new Error('Unknown deck type'));
    await joinTable({ server, table: { tableId: 't4', deckType: 'Constructed - Something New' } }, 'd1');
    expect(roomJoinTable).toHaveBeenCalled();
  });
});
