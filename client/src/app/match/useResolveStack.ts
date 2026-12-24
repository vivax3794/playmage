import { useState } from 'react';
import type { GameSessionState } from '../../core/game/gameSession';
import { followStack, resolvingStack, type StackFollow, type StackRequests } from '../../core/game/stackHistory';
import { actingPlayerId } from '../../core/game/turnControl';

/** Whether the stack is resolving (Arena's Resolve all, see core/game/stackHistory), kept up with each view and prompt. */
export function useResolveStack(state: GameSessionState, requests: StackRequests, autoResolve: boolean): boolean {
  const me = actingPlayerId(state.view, state.prompt) ?? state.playerId ?? null;
  const [follow, setFollow] = useState<StackFollow | null>(null);
  const next = followStack(follow, state.view, state.prompt, requests, me, autoResolve);
  if (next !== follow) setFollow(next);
  return resolvingStack(next);
}
