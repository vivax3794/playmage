import { useCallback } from 'react';
import { effectText } from '../../core/game/effectKey';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import { nextTriggerAnswer, planTriggers, savedTriggerOrder, triggerAsk } from '../../core/game/triggerOrder';
import { useDeckAnswers, useDeckTriggerOrder } from '../stores/deckAnswers';
import { usePlannedAnswers } from './usePlannedAnswers';

export interface TriggerOrder {
  /** the triggers to arrange in TriggerOrderPanel, in the deck's saved order as far as it goes; or null */
  ask: string[] | null;
  /** the arranged triggers are being answered, one question after another */
  answering: boolean;
  /** the order can be saved for the deck */
  canRemember: boolean;
  /** `order`: the first goes on the stack first, so the last resolves first */
  confirm(order: string[], remember: boolean): void;
}

/**
 * Simultaneous triggers ordered as one arrangement (core/game/triggerOrder), answered pick by pick while their
 * targets are chosen in between. With `deckId`, the arrangement starts from the deck's saved order and can be saved
 * to it; with `knownOrder` too, a batch the saved order places entirely goes on the stack without asking.
 */
export function useTriggerOrder(session: GameSession, state: GameSessionState, enabled: boolean, deckId: string | null, knownOrder: boolean): TriggerOrder {
  const planned = usePlannedAnswers(session, state, nextTriggerAnswer);
  const saved = useDeckTriggerOrder(deckId);
  const { prompt, awaitingServer } = state;
  const asked = enabled && !planned.planned && !awaitingServer && prompt !== planned.answered ? triggerAsk(prompt) : null;
  const cards = prompt?.kind === 'target' ? prompt.cards ?? {} : {};
  const arranged = asked ? savedTriggerOrder(asked, cards, saved) : null;
  const { start } = planned;
  if (arranged?.known && knownOrder && prompt) start(planTriggers(prompt, arranged.order));
  const ask = arranged && !(arranged.known && knownOrder) ? arranged.order : null;

  const confirm = useCallback((order: string[], remember: boolean) => {
    if (!ask || !prompt || prompt.kind !== 'target') return;
    if (remember && deckId) useDeckAnswers.getState().saveTriggers(deckId, order.map((id) => (prompt.cards?.[id] ? effectText(prompt.cards[id]) : id)));
    start(planTriggers(prompt, order));
  }, [ask, prompt, deckId, start]);
  return { ask, answering: planned.answering, canRemember: !!deckId, confirm };
}
