import { useCallback } from 'react';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import { nextTriggerAnswer, planTriggers, triggerAsk } from '../../core/game/triggerOrder';
import { useAutoAnswers } from '../stores/autoAnswers';
import { usePlannedAnswers } from './usePlannedAnswers';

export interface TriggerOrder {
  /** the triggers to arrange in TriggerOrderPanel, or null */
  ask: string[] | null;
  /** the arranged triggers are being answered, one question after another */
  answering: boolean;
  /** `order`: the first goes on the stack first, so the last resolves first */
  confirm(order: string[]): void;
}

/**
 * Simultaneous triggers ordered as one arrangement (core/game/triggerOrder), answered pick by pick while their
 * targets are chosen in between. "Order automatically" (useAutoOrder) answers instead while it is on.
 */
export function useTriggerOrder(session: GameSession, state: GameSessionState, enabled: boolean): TriggerOrder {
  const planned = usePlannedAnswers(session, state, nextTriggerAnswer);
  const { gameId, prompt, awaitingServer } = state;
  const autoOrdering = useAutoAnswers((answers) => !!answers.autoOrdering[gameId]);
  const ask = enabled && !autoOrdering && !planned.planned && !awaitingServer && prompt !== planned.answered ? triggerAsk(prompt) : null;
  const { start } = planned;
  const confirm = useCallback((order: string[]) => {
    if (ask && prompt) start(planTriggers(prompt, order));
  }, [ask, prompt, start]);
  return { ask, answering: planned.answering, confirm };
}
