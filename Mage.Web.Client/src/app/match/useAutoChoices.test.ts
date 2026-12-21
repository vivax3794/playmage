import { describe, expect, it } from 'vitest';
import type { GameView } from '../../protocol/generated/views';
import type { Interaction } from '../../core/game/interaction';
import type { Prompt } from '../../core/game/prompt';
import { promptKey } from './useAutoChoices';

const targetPlayer: Prompt = {
  kind: 'target', message: '', text: 'Select target player', options: {},
  targets: ['me', 'opp'], cards: null, required: true, chosen: [], doneLabel: null,
};
const state = (stack: string[]) => ({
  interaction: { mode: 'target', prompt: targetPlayer } as Interaction,
  view: { stack: Object.fromEntries(stack.map((id) => [id, { id }])) } as unknown as GameView,
});

describe('promptKey', () => {
  it('tells apart the same question asked for the next trigger once the last one is on the stack', () => {
    expect(promptKey(state(['t1']))).not.toBe(promptKey(state(['t1', 't2'])));
  });
  it('matches the same question asked again with nothing new on the stack', () => {
    expect(promptKey(state(['t1']))).toBe(promptKey(state(['t1'])));
  });
});
