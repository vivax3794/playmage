// @vitest-environment happy-dom
import { describe, expect, test, vi } from 'vitest';
import { createFakeConnection } from '../../test/fakeConnection';

async function load() {
  vi.resetModules();
  const connection = createFakeConnection();
  vi.doMock('../connection', () => connection);
  vi.doMock('../ui/imageCache', () => ({ warmDeck: vi.fn() }));
  const { useEvents } = await import('./events');
  return { useEvents, connection };
}

describe('building for an event', () => {
  test("submits the deck with the server's deckSubmit and marks it submitted", async () => {
    const { useEvents, connection } = await load();
    connection.api.deckSubmit = vi.fn(async () => true);
    useEvents.setState({ construct: { tableId: 't1', submitted: false } as never });
    const deck = { name: 'Pool', cards: [], sideboard: [] };

    expect(await useEvents.getState().submit(deck)).toBe(true);
    expect(connection.api.deckSubmit).toHaveBeenCalledWith('t1', deck);
    expect(useEvents.getState().construct?.submitted).toBe(true);
  });

  test('a refused deck stays unsubmitted', async () => {
    const { useEvents, connection } = await load();
    connection.api.deckSubmit = vi.fn(async () => false);
    useEvents.setState({ construct: { tableId: 't1', submitted: false } as never });

    expect(await useEvents.getState().submit({ name: 'Pool', cards: [], sideboard: [] })).toBe(false);
    expect(useEvents.getState().construct?.submitted).toBe(false);
  });
});
