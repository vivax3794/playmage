import { describe, expect, it } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { libraryAsk, nextLibraryAnswer, pilePicks, planLibrary, type LibraryPlan } from './libraryOrder';
import { parsePrompt, type Prompt } from './prompt';

/** A card question as the servers send it: `cards` shown, `targets` still choosable, `chosen` already chosen. */
function ask(message: string, cards: string[], chosen: string[] = [], targets = cards.filter((id) => !chosen.includes(id))): Prompt {
  return parsePrompt('GAME_TARGET', {
    message,
    cardsView1: Object.fromEntries(cards.map((id) => [id, { id, name: id } as CardView])),
    targets,
    flag: false,
    options: { chosenTargets: chosen },
  } as never);
}

const SCRY = 'Select cards to PUT on the BOTTOM of your library (Scry)';
const SURVEIL = 'Select cards to PUT into your GRAVEYARD (Surveil)';
const TOP = 'Select card ORDER to put on the TOP of your library (last one chosen will be topmost)';
const BOTTOM = 'Select card ORDER to put on the BOTTOM of your library (last one chosen will be bottommost)';

/**
 * Plays a server's ordering loop against the plan: the picks it is sent, then the library it leaves, top first.
 * Each pick goes onto the library at once; the last card of a pile goes without asking.
 */
function library(top: string[], bottom: string[], plan: LibraryPlan): { top: string[]; bottom: string[] } {
  const pile = (cards: string[], to: 'top' | 'bottom', message: string) => {
    const left = [...cards];
    let placed: string[] = [];
    while (left.length > 1) {
      const answer = nextLibraryAnswer(plan, ask(message, left));
      if (answer === 'mismatch' || answer.command.type !== 'uuid' || !answer.command.id) throw new Error('mismatch');
      const id = answer.command.id;
      left.splice(left.indexOf(id), 1);
      placed = to === 'top' ? [id, ...placed] : [...placed, id];
      plan = answer.plan ?? { aside: null, top: [], bottom: [] };
    }
    return to === 'top' ? [...left, ...placed] : [...placed, ...left];
  };
  const bottomPile = bottom.length > 0 ? pile(bottom, 'bottom', BOTTOM) : [];
  return { top: top.length > 0 ? pile(top, 'top', TOP) : [], bottom: bottomPile };
}

describe('libraryAsk', () => {
  it('reads scry, surveil and the ordering questions of both servers', () => {
    expect(libraryAsk(ask(SCRY, ['a', 'b']))).toEqual({ kind: 'split', aside: 'bottom', cards: ['a', 'b'] });
    expect(libraryAsk(ask('Select card to PUT on the BOTTOM of your library (Scry)', ['a']))).toMatchObject({ kind: 'split', aside: 'bottom' });
    expect(libraryAsk(ask(SURVEIL, ['a', 'b']))).toMatchObject({ kind: 'split', aside: 'graveyard' });
    expect(libraryAsk(ask(TOP, ['a', 'b']))).toEqual({ kind: 'order', pile: 'top', cards: ['a', 'b'] });
    expect(libraryAsk(ask('Select card ORDER to put on the BOTTOM of Alice\'s library (last one chosen will be bottommost)', ['a', 'b'])))
      .toMatchObject({ kind: 'order', pile: 'bottom' });
    expect(libraryAsk(ask('Select a card to put into your hand', ['a', 'b']))).toBeNull();
  });
});

describe('pilePicks', () => {
  it('picks the deepest first to the top, the topmost first to the bottom, leaving one card unpicked', () => {
    expect(pilePicks(['a', 'b', 'c'], 'top')).toEqual(['c', 'b']);
    expect(pilePicks(['a', 'b', 'c'], 'bottom')).toEqual(['a', 'b']);
    expect(pilePicks(['a'], 'top')).toEqual([]);
  });
});

describe('a library plan', () => {
  it('leaves each pile as it was shown', () => {
    for (const shown of [['a', 'b'], ['a', 'b', 'c'], ['d', 'a', 'c', 'b']]) {
      const top = planLibrary({ kind: 'order', pile: 'top', cards: shown }, shown);
      expect(library(shown, [], top).top).toEqual(shown);
      const bottom = planLibrary({ kind: 'order', pile: 'bottom', cards: shown }, shown);
      expect(library([], shown, bottom).bottom).toEqual(shown);
    }
  });

  it('answers a scry 4: the cards for the bottom one by one, Done, then both orderings', () => {
    const scry = ask(SCRY, ['a', 'b', 'c', 'd']);
    let plan: LibraryPlan | null = planLibrary(libraryAsk(scry)!, ['d', 'a'], ['c', 'b']);
    const first = nextLibraryAnswer(plan, scry);
    expect(first).toMatchObject({ command: { type: 'uuid', id: 'c' } });
    plan = (first as { plan: LibraryPlan }).plan;
    const second = nextLibraryAnswer(plan, ask(SCRY, ['a', 'b', 'c', 'd'], ['c']));
    expect(second).toMatchObject({ command: { type: 'uuid', id: 'b' } });
    const done = nextLibraryAnswer(plan, ask(SCRY, ['a', 'b', 'c', 'd'], ['c', 'b']));
    expect(done).toMatchObject({ command: { type: 'uuid', id: null } });
    plan = (done as { plan: LibraryPlan }).plan!;
    expect(library(['a', 'd'], ['b', 'c'], plan)).toEqual({ top: ['d', 'a'], bottom: ['c', 'b'] });
  });

  it('finishes a scry with nothing to the bottom with Done', () => {
    const scry = ask(SCRY, ['a', 'b']);
    expect(nextLibraryAnswer(planLibrary(libraryAsk(scry)!, ['b', 'a'], []), scry)).toEqual({
      command: { type: 'uuid', id: null },
      plan: { aside: null, top: ['a'], bottom: [] },
    });
  });

  it('goes on to the ordering when the server ends the multi-select by itself', () => {
    const plan = planLibrary({ kind: 'split', aside: 'bottom', cards: ['a', 'b'] }, [], ['b', 'a']);
    expect(nextLibraryAnswer(plan, ask(BOTTOM, ['a', 'b']))).toEqual({ command: { type: 'uuid', id: 'b' }, plan: null });
  });

  it('surveils: the graveyard cards chosen, the top ordered', () => {
    const surveil = ask(SURVEIL, ['a', 'b', 'c']);
    const plan = planLibrary(libraryAsk(surveil)!, ['c', 'a'], ['b']);
    expect(plan).toEqual({ aside: ['b'], top: ['a'], bottom: [] });
  });

  it('gives up on a question it didn\'t plan for', () => {
    const plan = planLibrary({ kind: 'order', pile: 'top', cards: ['a', 'b', 'c'] }, ['a', 'b', 'c']);
    expect(nextLibraryAnswer(plan, ask(TOP, ['a', 'x', 'c']))).toBe('mismatch');
    expect(nextLibraryAnswer(plan, ask(BOTTOM, ['a', 'b', 'c']))).toBe('mismatch');
    expect(nextLibraryAnswer(plan, ask('Select a card to put into your hand', ['a', 'b']))).toBe('mismatch');
    const scry = planLibrary({ kind: 'split', aside: 'bottom', cards: ['a', 'b'] }, ['a'], ['b']);
    expect(nextLibraryAnswer(scry, ask(SCRY, ['a', 'b'], ['a']))).toBe('mismatch');
  });
});
