import { useCallback } from 'react';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import { libraryAsk, nextLibraryAnswer, planLibrary, type LibraryAsk } from '../../core/game/libraryOrder';
import { usePlannedAnswers } from './usePlannedAnswers';

export interface LibraryOrder {
  /** the question to arrange in LibraryOrderPanel, or null */
  ask: LibraryAsk | null;
  /** the arranged cards are being answered, one question after another */
  answering: boolean;
  confirm(top: string[], aside: string[]): void;
}

/**
 * Scry, surveil and "in any order" questions as one arrangement (core/game/libraryOrder): asks for it, then answers
 * the server's follow-up questions from it. A question it didn't plan for goes back to the player.
 */
export function useLibraryOrder(session: GameSession, state: GameSessionState, enabled: boolean): LibraryOrder {
  const planned = usePlannedAnswers(session, state, nextLibraryAnswer);
  const { prompt, awaitingServer } = state;
  const ask = enabled && !planned.planned && !awaitingServer && prompt !== planned.answered ? libraryAsk(prompt) : null;
  const { start } = planned;
  const confirm = useCallback((top: string[], aside: string[]) => {
    if (ask) start(planLibrary(ask, top, aside));
  }, [ask, start]);
  return { ask, answering: planned.answering, confirm };
}
