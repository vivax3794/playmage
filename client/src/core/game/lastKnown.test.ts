import { describe, expect, test } from 'vitest';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { NO_LAST_KNOWN, rememberDeparted } from './lastKnown';

const SOURCE = 'ee-1';
const permanent = { id: SOURCE, name: 'Engineered Explosives', controlled: true, counters: [{ name: 'charge', count: 2 }] } as PermanentView;
// what the server sends for the sacrificed source: the card in the graveyard, no counters
const fromGraveyard = { id: SOURCE, name: 'Engineered Explosives', counters: [] } as unknown as CardView;
const ability = { id: 'ability-1', name: 'Ability', sourceCard: fromGraveyard } as unknown as CardView;

const board = (battlefield: Record<string, PermanentView>, stack: Record<string, CardView> = {}, turn = 3) =>
  ({ turn, players: [{ playerId: 'me', battlefield }], stack } as unknown as GameView);

describe('rememberDeparted', () => {
  test('a permanent that leaves the battlefield is remembered as last seen there', () => {
    const known = rememberDeparted(NO_LAST_KNOWN, board({ [SOURCE]: permanent }), board({}, { 'ability-1': ability }));
    expect(known[SOURCE]).toBe(permanent);
  });

  test('the memory lasts the turn, and past it while an ability of the permanent is on the stack', () => {
    const gone = board({});
    const known = rememberDeparted(NO_LAST_KNOWN, board({ [SOURCE]: permanent }), gone);
    expect(rememberDeparted(known, gone, gone)).toBe(known);
    expect(rememberDeparted(known, gone, board({}, {}, 4))).toBe(NO_LAST_KNOWN);
    expect(rememberDeparted(known, gone, board({}, { 'ability-1': ability }, 4))[SOURCE]).toBe(permanent);
  });

  test('a permanent back on the battlefield is forgotten', () => {
    const known = rememberDeparted(NO_LAST_KNOWN, board({ [SOURCE]: permanent }), board({}));
    expect(rememberDeparted(known, board({}), board({ [SOURCE]: permanent }))).toBe(NO_LAST_KNOWN);
  });

  test('nothing is remembered while the battlefield keeps its permanents', () => {
    const onBoard = board({ [SOURCE]: permanent });
    expect(rememberDeparted(NO_LAST_KNOWN, onBoard, onBoard)).toBe(NO_LAST_KNOWN);
    expect(rememberDeparted(NO_LAST_KNOWN, null, onBoard)).toBe(NO_LAST_KNOWN);
  });
});
