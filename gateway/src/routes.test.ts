import { describe, expect, test } from 'vitest';
import { Routes } from './routes.js';

const GAME = '55555555-5555-4555-8555-555555555555';
const CARD = '66666666-6666-4666-8666-666666666666';

describe('Routes', () => {
  test('learns every UUID in a message, keys included, and keeps the first server it heard one from', () => {
    const routes = new Routes();
    routes.learn({ method: 'START_GAME', data: { gameId: GAME, hand: { [CARD]: { name: 'Island' } } } }, 'a');
    routes.learn({ result: [GAME] }, 'b');
    expect(routes.serverOf(['', GAME])).toBe('a');
    expect(routes.serverOf([{ cards: [CARD] }])).toBe('a');
    expect(routes.serverOf(['', 'not-an-id', 3])).toBeUndefined();
    expect(routes.size).toBe(2);
  });
});
