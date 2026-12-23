import { describe, expect, test } from 'vitest';
import type { CardView, GameView, PermanentView } from '../../protocol/generated/views';
import { NO_LAST_KNOWN, rememberSources } from './lastKnown';

const SOURCE = 'ee-1';
const permanent = { id: SOURCE, name: 'Engineered Explosives', controlled: true, counters: [{ name: 'charge', count: 2 }] } as PermanentView;
// what the server sends for the sacrificed source: the card in the graveyard, no counters
const fromGraveyard = { id: SOURCE, name: 'Engineered Explosives', counters: [] } as unknown as CardView;
const ability = { id: 'ability-1', name: 'Ability', sourceCard: fromGraveyard } as unknown as CardView;

const board = (battlefield: Record<string, PermanentView>, stack: Record<string, CardView> = {}) =>
  ({ players: [{ playerId: 'me', battlefield }], stack } as unknown as GameView);

describe('rememberSources', () => {
  test('a source sacrificed for its ability is remembered as last seen on the battlefield', () => {
    const known = rememberSources(NO_LAST_KNOWN, board({ [SOURCE]: permanent }), board({}, { 'ability-1': ability }));
    expect(known[SOURCE]).toBe(permanent);
  });

  test('the memory lasts while the ability is on the stack, and goes with it', () => {
    const sacrificed = board({}, { 'ability-1': ability });
    const known = rememberSources(NO_LAST_KNOWN, board({ [SOURCE]: permanent }), sacrificed);
    expect(rememberSources(known, sacrificed, sacrificed)).toBe(known);
    expect(rememberSources(known, sacrificed, board({}))).toBe(NO_LAST_KNOWN);
  });

  test('a source still on the battlefield, or never seen there, is not remembered', () => {
    const onBoard = board({ [SOURCE]: permanent }, { 'ability-1': ability });
    expect(rememberSources(NO_LAST_KNOWN, onBoard, onBoard)).toBe(NO_LAST_KNOWN);
    expect(rememberSources(NO_LAST_KNOWN, null, board({}, { 'ability-1': ability }))).toBe(NO_LAST_KNOWN);
  });
});
