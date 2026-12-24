import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import type { Command } from '../../core/game/interaction';
import type { Prompt } from '../../core/game/prompt';

/** What a plan answers a question with: a command and the plan left, or nothing ('wait': not its question). */
export type PlannedAnswer<Plan> = { command: Command; plan: Plan | null } | 'wait' | 'mismatch';

/** The plan, and its last answer: the question it answers and what to send. */
interface Answering<Plan> {
  plan: Plan | null;
  prompt: Prompt | null;
  command: Command | null;
}

export interface PlannedAnswers<Plan> {
  /** a plan is set: no new arrangement is asked for */
  planned: boolean;
  /** the question shown is one the plan answers, so no other overlay takes it */
  answering: boolean;
  /** the question the plan answered last, which stays unasked while the server replies */
  answered: Prompt | null;
  start(plan: Plan): void;
}

/**
 * Answers the server's questions, one after another, from a plan made at once (an arrangement of cards). Questions
 * the plan waits through go to the player; one it can't answer ends it.
 */
export function usePlannedAnswers<Plan>(session: GameSession, state: GameSessionState, next: (plan: Plan, prompt: Prompt | null) => PlannedAnswer<Plan>): PlannedAnswers<Plan> {
  const [answering, setAnswering] = useState<Answering<Plan>>({ plan: null, prompt: null, command: null });
  const { prompt, awaitingServer } = state;
  const answer = answering.plan && prompt && !awaitingServer && prompt !== answering.prompt ? next(answering.plan, prompt) : null;
  if (answer === 'mismatch') setAnswering({ plan: null, prompt: null, command: null });
  else if (answer && answer !== 'wait') setAnswering({ plan: answer.plan, prompt, command: answer.command });

  const sent = useRef<Answering<Plan> | null>(null);
  useEffect(() => {
    if (!answering.command || sent.current === answering) return;
    sent.current = answering;
    void session.respond(answering.command).catch(() => undefined);
  }, [answering, session]);

  const start = useCallback((plan: Plan) => setAnswering({ plan, prompt: null, command: null }), []);
  return { planned: !!answering.plan, answering: !!answering.plan && answer !== 'wait', answered: answering.prompt, start };
}
