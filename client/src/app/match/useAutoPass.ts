import { useEffect, useRef } from 'react';
import { autoAnswer, type AutoAnswer } from '../../core/game/autoPass';
import type { Command } from '../../core/game/interaction';
import type { GameSession, GameSessionState } from '../../core/game/gameSession';
import { useSettings } from '../stores/settings';

/** Long enough to see what changed on the board, short enough not to feel like waiting. */
const BEAT_MS = 280;
/** Passing the turn: quick, but each step still reads on the phase ladder as it goes by. */
const PASS_TURN_BEAT_MS = 120;

const COMMANDS: Record<AutoAnswer, Command> = {
  pass: { type: 'boolean', value: false },
  // confirming the declaration with nothing chosen
  noAttacks: { type: 'boolean', value: true },
  noBlocks: { type: 'boolean', value: true },
  resolveStack: { type: 'action', action: 'PASS_PRIORITY_UNTIL_STACK_RESOLVED' },
};
const CANCEL_SKIPS: Command = { type: 'action', action: 'PASS_PRIORITY_CANCEL_ALL_ACTIONS' };

/**
 * Answers for the player when they have nothing to decide (see core/game/autoPass): passing priority with nothing
 * to play, declaring no attacks or blocks when nothing can. Holding priority turns it off. Returns what it is about
 * to answer, so the decision corner can say so. passTurn (Arena's ">>") passes everything this turn, and resolving
 * (useResolveStack) every priority while the stack resolves, holding or not.
 */
export function useAutoPass(session: GameSession, state: GameSessionState, enabled: boolean, passTurn = false, resolving = false): AutoAnswer | null {
  const autoPass = useSettings((store) => store.settings.autoPass);
  const autoSkipCombat = useSettings((store) => store.settings.autoSkipCombat);
  const abilitiesOnTheirTurn = useSettings((store) => store.settings.abilitiesOnTheirTurn);
  const combatStops = useSettings((store) => store.settings.combatStops);
  const beginCombatStop = useSettings((store) => !!store.settings.stops.yourTurn?.beforeCombat);
  const fullControl = useSettings((store) => store.fullControl);
  const answer = (enabled || passTurn || resolving) && state.mode === 'play' && !state.awaitingServer && !state.gameOver
    ? autoAnswer(state.view, state.prompt, { autoPass, autoSkipCombat, abilitiesOnTheirTurn, fullControl, passTurn, combatStops, beginCombatStop, resolving })
    : null;

  // the server's Resolve the stack, once handed the passing, runs until something new reaches the stack; when the
  // client stops resolving before the stack is empty (the opponent did something, or a stack the same length hid it
  // from the server), the server's has to stop too
  const serverResolving = useRef(false);
  const stackEmpty = Object.keys(state.view?.stack ?? {}).length === 0;
  useEffect(() => {
    if (resolving || !serverResolving.current) return;
    serverResolving.current = false;
    if (!stackEmpty) void session.respond(CANCEL_SKIPS).catch(() => undefined);
  }, [resolving, stackEmpty, session]);

  useEffect(() => {
    if (!answer) return;
    const timer = setTimeout(() => {
      if (answer === 'resolveStack') serverResolving.current = true;
      void session.respond(COMMANDS[answer]).catch(() => undefined);
    }, passTurn || resolving ? PASS_TURN_BEAT_MS : BEAT_MS);
    return () => clearTimeout(timer);
  }, [answer, passTurn, resolving, session, state.prompt]);

  return answer;
}
