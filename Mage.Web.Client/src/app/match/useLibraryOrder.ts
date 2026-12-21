import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import type { Command } from '../../core/game/interaction';
import { libraryAsk, nextLibraryAnswer, planLibrary, type LibraryAsk, type LibraryPlan } from '../../core/game/libraryOrder';
import type { Prompt } from '../../core/game/prompt';

export interface LibraryOrder {
  /** the question to arrange in LibraryOrderPanel, or null */
  ask: LibraryAsk | null;
  /** the arranged cards are being answered, one question after another */
  answering: boolean;
  confirm(top: string[], aside: string[]): void;
}

/** The answers still to give, and the last one: the question it answers and what to send. */
interface Answering {
  plan: LibraryPlan | null;
  prompt: Prompt | null;
  command: Command | null;
}

const IDLE: Answering = { plan: null, prompt: null, command: null };

/**
 * Scry, surveil and "in any order" questions as one arrangement (core/game/libraryOrder): asks for it, then answers
 * the server's follow-up questions from it. A question it didn't plan for goes back to the player.
 */
export function useLibraryOrder(session: GameSession, state: GameSessionState, enabled: boolean): LibraryOrder {
  const [answering, setAnswering] = useState<Answering>(IDLE);
  const { prompt, awaitingServer } = state;
  if (answering.plan && prompt && !awaitingServer && prompt !== answering.prompt) {
    const next = nextLibraryAnswer(answering.plan, prompt);
    setAnswering(next === 'mismatch' ? IDLE : { plan: next.plan, prompt, command: next.command });
  }
  const sent = useRef<Answering>(IDLE);
  useEffect(() => {
    if (!answering.command || sent.current === answering) return;
    sent.current = answering;
    void session.respond(answering.command).catch(() => undefined);
  }, [answering, session]);

  const ask = enabled && !answering.plan && !awaitingServer && prompt !== answering.prompt ? libraryAsk(prompt) : null;
  const confirm = useCallback((top: string[], aside: string[]) => {
    if (ask) setAnswering({ plan: planLibrary(ask, top, aside), prompt: null, command: null });
  }, [ask]);
  return { ask, answering: !!answering.plan, confirm };
}
