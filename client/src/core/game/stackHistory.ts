import type { CardView, GameView, StackAbilityView } from '../../protocol/generated/views';
import type { Prompt } from './prompt';
import { chosenModes } from './stackTargets';

/** When each object on the stack was first seen, and whose it is, since the stack was last empty. */
export interface StackHistory {
  next: number;
  seen: Readonly<Record<string, { at: number; mine: boolean | null; passive: boolean }>>;
}

/**
 * A triggered ability its controller chose nothing for: no targets, no modes. An opponent's doesn't count as them
 * doing something. Objects the server doesn't type as triggered count as chosen.
 */
function passiveTrigger(card: CardView): boolean {
  return !!card.abilityType?.startsWith('TRIGGERED') && !(card.targets ?? []).some(Boolean) && chosenModes(card).length === 0;
}

export const EMPTY_STACK_HISTORY: StackHistory = { next: 0, seen: {} };

/** Who controls a stack object. The servers leave an ability's own controller out: its source's stands in. */
export function controllerOf(card: CardView): string | undefined {
  return card.controllerId ?? (card as StackAbilityView).sourceCard?.controllerId;
}

/** The history with what's on the stack now; an empty stack starts it over. `me` is the acting player. */
export function advanceStackHistory(history: StackHistory, view: GameView | null | undefined, me: string | null): StackHistory {
  const objects = Object.entries(view?.stack ?? {});
  if (objects.length === 0) return history.next === 0 ? history : EMPTY_STACK_HISTORY;
  // the stack lists its top first, and objects that arrive together go on bottom first: the top one is the newest
  const fresh = objects.filter(([id]) => !history.seen[id]).reverse();
  if (fresh.length === 0) return history;
  const seen = { ...history.seen };
  let next = history.next;
  for (const [id, card] of fresh) {
    const controller = controllerOf(card);
    seen[id] = { at: next++, mine: controller && me ? controller === me : null, passive: passiveTrigger(card) };
  }
  return { next, seen };
}

/** What the player asked of the stack, each a count that goes up by one per request. */
export interface StackRequests {
  /** a card or ability chosen at priority: a cast, an activation, a land played */
  acted: number;
  /** Resolve the stack */
  resolve: number;
  /** Cancel, or Full Control turned on */
  cancel: number;
}

/**
 * Arena's Resolve all, decided on the client: while it's on, priority is passed until the stack is empty. It turns
 * on with Resolve the stack, or by itself (with `autoResolve`) when the player's action puts something on the stack
 * or the player's triggers start a new one; it turns off when the stack empties, on Cancel, or when the opponent puts something new on the stack: a spell, an
 * activated ability, or a trigger they chose targets or modes for. Objects of unknown controller count as the
 * opponent's.
 */
export interface StackFollow {
  view: GameView | null | undefined;
  prompt: Prompt | null;
  requests: StackRequests;
  history: StackHistory;
  /** the player acted and nothing of theirs has reached the stack yet: the first that does turns resolving on */
  pending: boolean;
  /** resolving the stack: objects first seen at or after this that aren't the player's turn it off */
  since: number | null;
}

const NO_REQUESTS: StackRequests = { acted: 0, resolve: 0, cancel: 0 };

/** The stack after a new view, prompt or request of the player. */
export function followStack(
  prev: StackFollow | null,
  view: GameView | null | undefined,
  prompt: Prompt | null,
  requests: StackRequests,
  me: string | null,
  autoResolve: boolean,
): StackFollow {
  if (prev && prev.view === view && prev.prompt === prompt && prev.requests === requests) return prev;
  const asked = prev?.requests ?? NO_REQUESTS;
  const before = prev?.history ?? EMPTY_STACK_HISTORY;
  const history = advanceStackHistory(before, view, me);
  let pending = prev?.pending ?? false;
  let since = prev?.since ?? null;
  if (requests.cancel !== asked.cancel) {
    pending = false;
    since = null;
  }
  const acted = requests.acted !== asked.acted;
  if (acted) pending = autoResolve;
  if (requests.resolve !== asked.resolve && history.next > 0) since = history.next;
  const fresh = Object.entries(history.seen).filter(([id]) => !before.seen[id]).map(([, entry]) => entry);
  if (pending && fresh.some((entry) => entry.mine === true)) {
    pending = false;
    since ??= Math.min(...fresh.map((entry) => entry.at));
  }
  // a stack started over by the player's own triggers (an upkeep trigger, an ETB of the last object to resolve): the
  // opponent did nothing since it began
  const newStack = fresh.length > 0 && Object.keys(view?.stack ?? {}).every((id) => !before.seen[id]);
  if (autoResolve && newStack && fresh.some((entry) => entry.mine === true)) since ??= Math.min(...fresh.map((entry) => entry.at));
  // a mana ability, or anything else that left the stack alone: the next priority comes with nothing new of theirs
  if (pending && !acted && prompt !== prev?.prompt && prompt?.kind === 'priority') pending = false;
  if (history.next === 0) since = null;
  if (since !== null) {
    const from = since;
    if (Object.values(history.seen).some((entry) => entry.mine !== true && !entry.passive && entry.at >= from)) since = null;
  }
  return { view, prompt, requests, history, pending, since };
}

/** Whether the stack is resolving (see StackFollow): priority is the player's to pass. */
export function resolvingStack(follow: StackFollow | null): boolean {
  return follow !== null && follow.since !== null && Object.keys(follow.view?.stack ?? {}).length > 0;
}
