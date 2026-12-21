// @vitest-environment happy-dom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import type { PermanentView } from '../../protocol/generated/views';
import type { ManaAnswer } from '../../core/game/manaAnswers';
import type { PlayerBoard } from './boardModel';
import { useManaQuestion } from './manaQuestion';
import { useAutoPay } from './useAutoPay';

const plains = {
  id: 'plains-1',
  name: 'Plains',
  tapped: false,
  cardTypes: ['LAND'],
  subTypes: ['PLAINS'],
  rules: ['({T}: Add {W}.)'],
} as unknown as PermanentView;

const board: PlayerBoard = {
  isMe: true,
  player: { playerId: 'me', graveyard: {} },
  front: [],
  back: [{ key: 'plains', lead: plains, members: [plains] }],
} as unknown as PlayerBoard;

function payState(sourceId: string, stackRules: string[] = []): GameSessionState {
  return {
    playerId: 'me',
    awaitingServer: false,
    view: {
      myHand: {},
      stack: { [sourceId]: { id: sourceId, rules: stackRules } },
    },
    interaction: {
      mode: 'payMana',
      clickable: new Map([['plains-1', { type: 'uuid', id: 'plains-1' }]]),
      prompt: {
        kind: 'playMana',
        text: 'Pay {W}',
        message: `Pay {W}<div class='x'><font object_id='${sourceId}'>Spell</font></div>`,
        isX: false,
      },
    },
  } as unknown as GameSessionState;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useAutoPay (#477)', () => {
  test('taps a plain land when enabled, and stays idle when disabled (e.g. Full Control)', () => {
    const click = vi.fn();
    const session = { click, respond: vi.fn() } as unknown as GameSession;
    const state = payState('spell-1');

    const { rerender } = renderHook(({ enabled }) => useAutoPay(session, state, board, enabled), {
      initialProps: { enabled: false },
    });
    vi.advanceTimersByTime(500);
    expect(click).not.toHaveBeenCalled();

    rerender({ enabled: true });
    vi.advanceTimersByTime(500);
    expect(click).toHaveBeenCalledWith('plains-1');
  });

  test('does not auto-tap for a Converge spell like Prismatic Ending', () => {
    const click = vi.fn();
    const session = { click, respond: vi.fn() } as unknown as GameSession;
    const state = payState('ending-1', [
      '<i>Converge</i> &mdash; Exile target nonland permanent if its mana value is less than or equal to the number of colors of mana spent to cast this spell.',
    ]);

    renderHook(() => useAutoPay(session, state, board, true, { afterX: true }));
    vi.advanceTimersByTime(500);
    expect(click).not.toHaveBeenCalled();
  });

  test('does not hijack Three Tree City mana color choice after auto-paying its {2} cost with a plain land (#595)', () => {
    const click = vi.fn();
    const respond = vi.fn().mockResolvedValue(undefined);
    const session = { click, respond } as unknown as GameSession;
    const payTwo: GameSessionState = {
      playerId: 'me',
      awaitingServer: false,
      view: { myHand: {}, stack: {} },
      interaction: {
        mode: 'payMana',
        clickable: new Map([['plains-1', { type: 'uuid', id: 'plains-1' }]]),
        prompt: { kind: 'playMana', text: 'Pay {1}', message: 'Pay {1}', isX: false },
      },
    } as unknown as GameSessionState;

    const { rerender } = renderHook(({ state }) => useAutoPay(session, state, board, true), {
      initialProps: { state: payTwo },
    });
    vi.advanceTimersByTime(500);
    expect(click).toHaveBeenCalledWith('plains-1');

    const threeTreeChoice: GameSessionState = {
      playerId: 'me',
      awaitingServer: false,
      view: { myHand: {}, stack: {} },
      interaction: {
        mode: 'chooseChoice',
        clickable: new Map(),
        prompt: {
          kind: 'chooseChoice',
          text: 'Choose the color of mana to add',
          choice: {
            required: true,
            manaColorChoice: true,
            choices: ['White', 'Blue', 'Black', 'Red', 'Green'],
          },
        },
      },
    } as unknown as GameSessionState;

    rerender({ state: threeTreeChoice });
    vi.advanceTimersByTime(500);
    expect(respond).not.toHaveBeenCalled();
  });

  test('auto-pays generic with Sulfurous Springs free {C} ability and answers chooseAbility with {C} (#597)', () => {
    const springs = {
      id: 'springs-1',
      name: 'Sulfurous Springs',
      tapped: false,
      cardTypes: ['LAND'],
      subTypes: [],
      rules: [
        '{T}: Add {C}.',
        '{T}: Add {B}. Sulfurous Springs deals 1 damage to you.',
        '{T}: Add {R}. Sulfurous Springs deals 1 damage to you.',
      ],
    } as unknown as PermanentView;
    const springsBoard: PlayerBoard = {
      isMe: true,
      player: { playerId: 'me', graveyard: {} },
      front: [],
      back: [{ key: 'springs', lead: springs, members: [springs] }],
    } as unknown as PlayerBoard;

    const click = vi.fn();
    const respond = vi.fn().mockResolvedValue(undefined);
    const session = { click, respond } as unknown as GameSession;
    const payGeneric: GameSessionState = {
      playerId: 'me',
      awaitingServer: false,
      view: { myHand: {}, stack: {} },
      interaction: {
        mode: 'payMana',
        clickable: new Map([['springs-1', { type: 'uuid', id: 'springs-1' }]]),
        prompt: { kind: 'playMana', text: 'Pay {1}', message: 'Pay {1}', isX: false },
      },
    } as unknown as GameSessionState;

    const { rerender } = renderHook(({ state }) => useAutoPay(session, state, springsBoard, true, { painful: false }), {
      initialProps: { state: payGeneric },
    });
    vi.advanceTimersByTime(500);
    expect(click).toHaveBeenCalledWith('springs-1');

    const askAbility: GameSessionState = {
      playerId: 'me',
      awaitingServer: false,
      view: { myHand: {}, stack: {} },
      interaction: {
        mode: 'chooseAbility',
        clickable: new Map(),
        prompt: {
          kind: 'chooseAbility',
          text: 'Choose mana ability',
          choices: [
            { id: 'c', text: '{T}: Add {C}.' },
            { id: 'b', text: '{T}: Add {B}. Sulfurous Springs deals 1 damage to you.' },
            { id: 'r', text: '{T}: Add {R}. Sulfurous Springs deals 1 damage to you.' },
          ],
        },
      },
    } as unknown as GameSessionState;

    rerender({ state: askAbility });
    expect(respond).toHaveBeenCalledWith({ type: 'uuid', id: 'c' });
  });
});

describe('useAutoPay with Eldrazi Temple', () => {
  const temple = {
    id: 'temple-1',
    name: 'Eldrazi Temple',
    tapped: false,
    cardTypes: ['LAND'],
    subTypes: [],
    rules: ['{T}: Add {C}.', '{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.'],
  } as unknown as PermanentView;
  const templeBoard = {
    isMe: true,
    player: { playerId: 'me', graveyard: {} },
    front: [],
    back: [{ key: 'temple', lead: temple, members: [temple] }],
  } as unknown as PlayerBoard;
  const choices = [
    { id: 'one', text: '1. {T}: Add {C}.' },
    { id: 'two', text: '2. {T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.' },
  ];
  /** the Temple, paying for casting Thought-Knot Seer */
  const seer = {
    source: 'Eldrazi Temple',
    ability: '{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.',
    spell: 'Thought-Knot Seer',
    activating: false,
  };
  const paying: GameSessionState = {
    playerId: 'me',
    awaitingServer: false,
    view: { myHand: {}, stack: { seer: { id: 'seer', name: 'Thought-Knot Seer', rules: [] } } },
    interaction: {
      mode: 'payMana',
      clickable: new Map([['temple-1', { type: 'uuid', id: 'temple-1' }]]),
      prompt: { kind: 'playMana', text: 'Pay {1}', message: "Pay {1}<div><font object_id='seer'>Thought-Knot Seer</font></div>", isX: false },
    },
  } as unknown as GameSessionState;
  const asking = {
    ...paying,
    interaction: { mode: 'panel', clickable: new Map(), prompt: { kind: 'chooseAbility', text: 'Choose mana ability', choices } },
  } as unknown as GameSessionState;

  afterEach(() => useManaQuestion.setState({ question: null, cancelling: false }));

  describe('paying {2} for Idol of False Gods with Radiant Fountain, Crystal Grotto and the Temple', () => {
    const land = (id: string, name: string, rules: string[]) => ({ id, name, tapped: false, cardTypes: ['LAND'], subTypes: [], rules } as unknown as PermanentView);
    const fountain = land('fountain', 'Radiant Fountain', ['When Radiant Fountain enters, you gain 2 life.', '{T}: Add {C}.']);
    const grotto = land('grotto', 'Crystal Grotto', ['When Crystal Grotto enters, scry 1.', '{T}: Add {C}.']);
    const lands = { ...templeBoard, back: [fountain, grotto, temple].map((each) => ({ key: each.id, lead: each, members: [each] })) } as unknown as PlayerBoard;
    const idol: GameSessionState = {
      ...paying,
      view: { myHand: {}, stack: { idol: { id: 'idol', name: 'Idol of False Gods', rules: [] } } },
      interaction: {
        mode: 'payMana',
        clickable: new Map([fountain, grotto, temple].map((each) => [each.id!, { type: 'uuid', id: each.id }])),
        prompt: { kind: 'playMana', text: 'Pay {2}', message: "Pay {2}<div><font object_id='idol'>Idol of False Gods</font></div>", isX: false },
      },
    } as unknown as GameSessionState;
    const firstTap = (answers: ManaAnswer[]) => {
      const click = vi.fn();
      renderHook(() => useAutoPay({ click, respond: vi.fn() } as unknown as GameSession, idol, lands, true, { answers }));
      vi.advanceTimersByTime(500);
      return click.mock.calls[0]?.[0];
    };
    const saved = (pays: boolean) => [{ ...seer, spell: 'Idol of False Gods', pays }];

    test('taps the Temple first while unknown, so a try of its {C}{C} comes before anything else is tapped', () => {
      expect(firstTap([])).toBe('temple-1');
    });

    test('taps the Temple first when its {C}{C} pays for the spell', () => {
      expect(firstTap(saved(true))).toBe('temple-1');
    });

    test("leaves the Temple for last when its {C}{C} can't pay for the spell", () => {
      expect(firstTap(saved(false))).toBe('fountain');
    });
  });

  test.each([[true, 'two'], [false, 'one']])('answers by what the deck learned (pays: %s)', (pays, ability) => {
    const respond = vi.fn().mockResolvedValue(undefined);
    const session = { click: vi.fn(), respond } as unknown as GameSession;
    const answers = [{ ...seer, pays }];
    const { rerender } = renderHook(({ state }) => useAutoPay(session, state, templeBoard, true, { answers }), { initialProps: { state: paying } });
    vi.advanceTimersByTime(500);
    rerender({ state: asking });
    expect(respond).toHaveBeenCalledWith({ type: 'uuid', id: ability });
    expect(useManaQuestion.getState().question).toBeNull();
  });

  const tryTemple = (options: { poolRestricted?: boolean; pool?: Record<string, number> } = {}) => {
    const respond = vi.fn().mockResolvedValue(undefined);
    const onLearned = vi.fn();
    const session = { click: vi.fn(), respond } as unknown as GameSession;
    const me = { ...templeBoard, player: { ...templeBoard.player, manaPool: options.pool ?? {} } } as unknown as PlayerBoard;
    const hook = renderHook(({ state }) => useAutoPay(session, state, me, true, { onLearned, poolRestricted: options.poolRestricted }), { initialProps: { state: paying } });
    vi.advanceTimersByTime(500);
    hook.rerender({ state: asking });
    return { respond, onLearned, rerender: hook.rerender };
  };

  test('tries unknown restricted mana, and learns it pays when the payment ends', () => {
    const { respond, onLearned, rerender } = tryTemple();
    expect(respond).toHaveBeenCalledWith({ type: 'uuid', id: 'two' });
    rerender({ state: { ...paying, interaction: { mode: 'priority', clickable: new Map(), prompt: null } } as unknown as GameSessionState });
    expect(onLearned).toHaveBeenCalledWith({ ...seer, pays: true });
  });

  test("learns for an ability on the stack as activating its source, apart from casting it", () => {
    const onLearned = vi.fn();
    const session = { click: vi.fn(), respond: vi.fn().mockResolvedValue(undefined) } as unknown as GameSession;
    const idolAbility = { id: 'idol-ability', name: 'Idol of False Gods', mageObjectType: 'ABILITY_ACTIVATED', rules: [] };
    const payingAbility = {
      ...paying,
      view: { myHand: {}, stack: { 'idol-ability': idolAbility } },
      interaction: { ...paying.interaction, prompt: { kind: 'playMana', text: 'Pay {1}', message: "Pay {1}<div><font object_id='idol-ability'>Idol of False Gods</font></div>", isX: false } },
    } as unknown as GameSessionState;
    const { rerender } = renderHook(({ state }) => useAutoPay(session, state, templeBoard, true, { onLearned }), { initialProps: { state: payingAbility } });
    vi.advanceTimersByTime(500);
    rerender({ state: { ...asking, view: payingAbility.view } as unknown as GameSessionState });
    rerender({ state: { ...payingAbility, interaction: { mode: 'priority', clickable: new Map(), prompt: null } } as unknown as GameSessionState });
    expect(onLearned).toHaveBeenCalledWith({ ...seer, spell: 'Idol of False Gods', activating: true, pays: true });
  });

  test("cancels the cast when the tried mana doesn't pay", () => {
    const { respond, onLearned, rerender } = tryTemple();
    rerender({ state: { ...paying } });
    expect(onLearned).toHaveBeenCalledWith({ ...seer, pays: false });
    expect(respond).toHaveBeenLastCalledWith({ type: 'boolean', value: false });
  });

  test("asks instead of trying when the server wouldn't spend the tried mana by itself", () => {
    const { respond, onLearned } = tryTemple({ poolRestricted: true, pool: { green: 1 } });
    expect(respond).not.toHaveBeenCalled();
    expect(onLearned).not.toHaveBeenCalled();
    expect(useManaQuestion.getState().question).toEqual(seer);
  });

  test('leaves restricted mana to the player when it can neither answer nor try, and finishes cancelling the spell', () => {
    const respond = vi.fn().mockResolvedValue(undefined);
    const session = { click: vi.fn(), respond } as unknown as GameSession;
    const { rerender } = renderHook(({ state }) => useAutoPay(session, state, templeBoard, true), { initialProps: { state: paying } });
    vi.advanceTimersByTime(500);
    rerender({ state: asking });
    expect(respond).not.toHaveBeenCalled();
    expect(useManaQuestion.getState().question).toEqual(seer);

    useManaQuestion.setState({ cancelling: true });
    rerender({ state: { ...paying } });
    expect(respond).toHaveBeenCalledWith({ type: 'boolean', value: false });
    expect(useManaQuestion.getState()).toMatchObject({ question: null, cancelling: false });
  });
});
