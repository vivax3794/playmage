import type { Command } from './interaction';
import type { Prompt, TargetPrompt } from './prompt';

/**
 * Putting cards back on the library in an order, as one decision. The servers ask it one card at a time: scry and
 * surveil first ask which cards go aside (a multi-select), then each pile of two or more cards is ordered by picking
 * cards one by one (`PlayerImpl.putCardsOnTopOfLibrary` / `putCardsOnBottomOfLibrary`, and the Rust host's
 * `put_on_library`). The client shows the piles once and answers those questions itself.
 */

/** A question about putting cards on the library. */
export type LibraryAsk =
  /** scry or surveil: which cards go to the bottom or the graveyard; the rest stay on top */
  | { kind: 'split'; aside: 'bottom' | 'graveyard'; cards: string[] }
  /** the order of a pile going to the top or the bottom */
  | { kind: 'order'; pile: 'top' | 'bottom'; cards: string[] };

const SCRY = /to PUT on the BOTTOM of your library \(Scry\)/i;
const SURVEIL = /to PUT into your GRAVEYARD \(Surveil\)/i;
const ORDER = /card ORDER to put on the (TOP|BOTTOM) of\b/i;

function cardTarget(prompt: Prompt | null): TargetPrompt | null {
  return prompt?.kind === 'target' && prompt.cards ? prompt : null;
}

/** What a prompt asks about the library, or null for any other question. */
export function libraryAsk(prompt: Prompt | null): LibraryAsk | null {
  const target = cardTarget(prompt);
  if (!target) return null;
  if (SCRY.test(target.text)) return { kind: 'split', aside: 'bottom', cards: Object.keys(target.cards ?? {}) };
  if (SURVEIL.test(target.text)) return { kind: 'split', aside: 'graveyard', cards: Object.keys(target.cards ?? {}) };
  const order = ORDER.exec(target.text);
  if (order) return { kind: 'order', pile: order[1].toUpperCase() === 'TOP' ? 'top' : 'bottom', cards: target.targets };
  return null;
}

/**
 * The cards to pick, in turn, to leave a pile in this order (top of the library first). Each pick goes onto the
 * library at once, and the last card goes without asking: to the top, the topmost card is the one left over, so
 * the rest are picked from the deepest up; to the bottom, the bottommost is the one left over, so the rest are
 * picked from the top down.
 */
export function pilePicks(pile: readonly string[], to: 'top' | 'bottom'): string[] {
  return to === 'top' ? pile.slice(1).reverse() : pile.slice(0, -1);
}

/** The answers still to give, after the player arranged the cards. */
export interface LibraryPlan {
  /** the cards to choose in the scry or surveil multi-select, then Done; null once given */
  aside: string[] | null;
  /** the picks for each pile's ordering questions */
  top: string[];
  bottom: string[];
}

/**
 * The plan for an ask, with the cards in the piles the player arranged, each top of the library first: `top` stays
 * on top, `aside` goes to the bottom or the graveyard. An order ask only has its one pile, given as `top`.
 */
export function planLibrary(ask: LibraryAsk, top: readonly string[], aside: readonly string[] = []): LibraryPlan {
  if (ask.kind === 'order') {
    return { aside: null, top: ask.pile === 'top' ? pilePicks(top, 'top') : [], bottom: ask.pile === 'bottom' ? pilePicks(top, 'bottom') : [] };
  }
  return {
    aside: [...aside],
    top: pilePicks(top, 'top'),
    bottom: ask.aside === 'bottom' ? pilePicks(aside, 'bottom') : [],
  };
}

function finished(plan: LibraryPlan): boolean {
  return plan.aside === null && plan.top.length === 0 && plan.bottom.length === 0;
}

/**
 * The answer to a prompt that follows the plan, and the plan after it (null when nothing is left to answer);
 * 'mismatch' when the prompt isn't the one the plan expects, and the player should answer it.
 */
export function nextLibraryAnswer(plan: LibraryPlan, prompt: Prompt | null): { command: Command; plan: LibraryPlan | null } | 'mismatch' {
  const ask = libraryAsk(prompt);
  const target = cardTarget(prompt);
  if (!ask || !target) return 'mismatch';
  if (ask.kind === 'split') {
    const aside = plan.aside;
    if (!aside || target.chosen.some((id) => !aside.includes(id))) return 'mismatch';
    const missing = aside.find((id) => !target.chosen.includes(id));
    if (missing) {
      if (!target.targets.includes(missing)) return 'mismatch';
      return { command: { type: 'uuid', id: missing }, plan };
    }
    const next = { ...plan, aside: null };
    return { command: { type: 'uuid', id: null }, plan: finished(next) ? null : next };
  }
  // with every card chosen the server ends the multi-select by itself: the ordering is next
  const queue = plan[ask.pile];
  const pick = queue[0];
  if (pick === undefined || target.targets.length !== queue.length + 1 || !queue.every((id) => target.targets.includes(id))) return 'mismatch';
  const next = { ...plan, aside: null, [ask.pile]: queue.slice(1) };
  return { command: { type: 'uuid', id: pick }, plan: finished(next) ? null : next };
}
