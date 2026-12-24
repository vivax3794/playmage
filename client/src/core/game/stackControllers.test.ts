import { describe, expect, it } from 'vitest';
import type { CardView, GameView, PlayerView } from '../../protocol/generated/views';
import { withStackControllers } from './stackControllers';

const ME = 'me';
const THEM = 'them';

function player(playerId: string, name: string, zones: Partial<PlayerView> = {}): PlayerView {
  return { playerId, name, ...zones };
}

function view(parts: Partial<GameView> = {}, mine: Partial<PlayerView> = {}, theirs: Partial<PlayerView> = {}): GameView {
  return { myPlayerId: ME, players: [player(ME, 'Me', mine), player(THEM, 'Them', theirs)], ...parts };
}

const card = (id: string, extra: Partial<CardView> = {}): CardView => ({ id, name: id, ...extra });

describe('withStackControllers', () => {
  it('gives an ability the player whose battlefield holds its source', () => {
    const elf = card('elf');
    const next = view({ stack: { t1: card('t1', { abilityType: 'TRIGGERED_NONMANA', sourceCard: elf } as CardView) } }, { battlefield: { elf } });
    expect(withStackControllers(next, null, new Map()).stack?.t1.controllerId).toBe(ME);
  });

  it("finds a dying creature's trigger in the graveyard", () => {
    const bear = card('bear');
    const next = view({ stack: { t1: card('t1', { sourceCard: bear } as CardView) } }, {}, { graveyard: { bear } });
    expect(withStackControllers(next, null, new Map()).stack?.t1.controllerId).toBe(THEM);
  });

  it('gives a spell cast from hand to the viewer', () => {
    const previous = view({ myHand: { bolt: card('bolt') }, priorityPlayerName: 'Them' });
    const next = view({ stack: { bolt: card('bolt') } });
    expect(withStackControllers(next, previous, new Map()).stack?.bolt.controllerId).toBe(ME);
  });

  it('gives any other new spell to the player who held priority', () => {
    const previous = view({ priorityPlayerName: 'Them' });
    const next = view({ stack: { s1: card('s1') } });
    expect(withStackControllers(next, previous, new Map()).stack?.s1.controllerId).toBe(THEM);
  });

  it("gives a copy its original's controller, whoever held priority", () => {
    const known = new Map([['spell', ME]]);
    const previous = view({ stack: { spell: card('spell', { name: 'Fireball' }) }, priorityPlayerName: 'Them' });
    const next = view({ stack: { copy1: card('copy1', { name: 'Fireball', originalIsCopy: true }), spell: card('spell', { name: 'Fireball' }) } });
    expect(withStackControllers(next, previous, known).stack?.copy1.controllerId).toBe(ME);
  });

  it('gives a copy whose original is gone the controller of what just resolved', () => {
    const known = new Map([['trigger', ME]]);
    const previous = view({ stack: { trigger: card('trigger') }, priorityPlayerName: 'Them' });
    const next = view({ stack: { copy1: card('copy1', { name: 'Shock', originalIsCopy: true }) } });
    expect(withStackControllers(next, previous, known).stack?.copy1.controllerId).toBe(ME);
  });

  it('keeps a controller once worked out, after priority moves on', () => {
    const known = new Map<string, string>();
    withStackControllers(view({ stack: { s1: card('s1') } }), view({ priorityPlayerName: 'Me' }), known);
    const later = withStackControllers(view({ stack: { s1: card('s1') } }), view({ priorityPlayerName: 'Them' }), known);
    expect(later.stack?.s1.controllerId).toBe(ME);
  });

  it("keeps the server's own controller and the view itself when nothing is missing", () => {
    const next = view({ stack: { s1: card('s1', { controllerId: THEM }) } });
    expect(withStackControllers(next, view({ priorityPlayerName: 'Me' }), new Map())).toBe(next);
  });
});
