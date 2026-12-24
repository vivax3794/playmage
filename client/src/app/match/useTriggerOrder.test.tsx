import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectText } from '../../core/game/effectKey';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import { parsePrompt } from '../../core/game/prompt';
import type { CardView } from '../../protocol/generated/views';
import { useDeckAnswers } from '../stores/deckAnswers';
import { useTriggerOrder } from './useTriggerOrder';

const cards = {
  spawn: { id: 'spawn', name: 'Ability', sourceName: 'Glaring Fleshraker', rules: ['Whenever you cast a colorless spell, create a 0/1 Eldrazi Spawn token.'] } as CardView,
  copy: { id: 'copy', name: 'Ability', sourceName: 'Echoes of Eternity', rules: ['Whenever you cast a colorless spell, copy it.'] } as CardView,
};
const prompt = parsePrompt('GAME_TARGET', {
  message: 'Pick triggered ability (goes to the stack first)',
  cardsView1: cards,
  targets: ['spawn', 'copy'],
  flag: true,
  options: { queryType: 'PICK_ABILITY' },
} as never);
const state = { gameId: 'g', prompt, awaitingServer: false } as unknown as GameSessionState;

function hook(knownOrder: boolean) {
  const respond = vi.fn(() => Promise.resolve());
  const { result } = renderHook(() => useTriggerOrder({ respond } as unknown as GameSession, state, true, 'deck', knownOrder));
  return { result, respond };
}

describe('useTriggerOrder', () => {
  beforeEach(() => useDeckAnswers.setState({ triggers: { deck: [effectText(cards.copy), effectText(cards.spawn)] } }));

  it('opens the order in the deck\'s saved order', () => {
    const { result, respond } = hook(false);
    expect(result.current.ask).toEqual(['copy', 'spawn']);
    expect(respond).not.toHaveBeenCalled();
  });

  it('puts triggers the saved order places on the stack without asking, when allowed', () => {
    const { result, respond } = hook(true);
    expect(result.current.ask).toBeNull();
    expect(respond).toHaveBeenCalledTimes(1);
    expect(respond).toHaveBeenCalledWith({ type: 'uuid', id: 'copy' });
  });

  it('asks when the saved order doesn\'t place every trigger', () => {
    useDeckAnswers.setState({ triggers: { deck: [effectText(cards.spawn)] } });
    const { result, respond } = hook(true);
    expect(result.current.ask).toEqual(['spawn', 'copy']);
    expect(respond).not.toHaveBeenCalled();
  });
});
