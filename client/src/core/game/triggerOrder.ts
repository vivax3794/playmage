import type { CardView, StackAbilityView } from '../../protocol/generated/views';
import { controllerOf } from './stackHistory';
import { isTriggerOrderPrompt } from './autoAnswer';
import { effectText } from './effectKey';
import type { Command } from './interaction';
import type { Prompt } from './prompt';

/**
 * Ordering simultaneous triggers at once. Both servers ask "Pick triggered ability (goes to the stack first)" once
 * per trigger while two or more are left, putting each pick on the stack (and choosing its targets) before asking
 * again. The Java server keeps each trigger's id between the questions; the Rust host numbers the triggers left
 * afresh each time, so a trigger is also known by what it does.
 */

/** A trigger as planned: its id when planned, and what it does. */
interface Planned {
  id: string;
  effect: string;
}

/** The triggers still to put on the stack, in the order they go on it. */
export interface TriggerPlan {
  picks: Planned[];
}

/** The triggers of a trigger-order question, or null for any other question. */
export function triggerAsk(prompt: Prompt | null): string[] | null {
  if (!isTriggerOrderPrompt(prompt) || prompt.targets.length < 2) return null;
  return prompt.targets;
}

/** Identical triggers (same effect) gathered under the first of them, or each on its own when not `grouped`. */
export function triggerGroups(ids: readonly string[], cards: Record<string, CardView>, grouped: boolean): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  const byEffect = new Map<string, string>();
  for (const id of ids) {
    const effect = cards[id] ? effectText(cards[id]) : id;
    const head = grouped ? byEffect.get(effect) : undefined;
    if (head) groups.get(head)!.push(id);
    else {
      byEffect.set(effect, id);
      groups.set(id, [id]);
    }
  }
  return groups;
}

/**
 * A deck's saved trigger order (effects, the first going on the stack first) with `batch`'s order taken in: its
 * effects move together to where the first of them already was (or to the end), in the batch's order.
 */
export function withTriggerOrder(saved: readonly string[], batch: readonly string[]): string[] {
  const effects = [...new Set(batch)];
  const moving = new Set(effects);
  const at = saved.findIndex((effect) => moving.has(effect));
  const rest = saved.filter((effect) => !moving.has(effect));
  const insert = at < 0 ? rest.length : saved.slice(0, at).filter((effect) => !moving.has(effect)).length;
  return [...rest.slice(0, insert), ...effects, ...rest.slice(insert)];
}

/**
 * The triggers in the deck's saved order (stable among identical ones), those it doesn't know after them in the
 * server's order; `known` when the saved order places every one.
 */
export function savedTriggerOrder(ids: readonly string[], cards: Record<string, CardView>, saved: readonly string[]): { order: string[]; known: boolean } {
  const rank = new Map(saved.map((effect, index) => [effect, index]));
  const place = (id: string) => (cards[id] ? rank.get(effectText(cards[id])) : undefined) ?? Infinity;
  const order = ids.map((id, index) => ({ id, index, at: place(id) }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map((each) => each.id);
  return { order, known: ids.every((id) => place(id) !== Infinity) };
}

/** What drawing a trigger takes, kept with a deck's saved triggers: its text, type and its source's printing. */
export function triggerSnapshot(card: CardView): CardView {
  const ability = card as StackAbilityView & { sourceName?: string };
  const source = ability.sourceCard;
  return {
    id: effectText(card),
    name: card.name,
    sourceName: ability.sourceName,
    rules: (card.rules ?? []).filter((line) => !/^(?:<i>)?\s*(?:Related objects|Target on stack):/i.test(line)),
    abilityType: card.abilityType,
    sourceCard: source && Object.fromEntries(PRINTING.filter((key) => key in source).map((key) => [key, (source as Record<string, unknown>)[key]])),
  } as CardView;
}

/** The source card's fields that draw its printing (CardFace) */
const PRINTING = ['id', 'name', 'displayName', 'expansionSetCode', 'setCode', 'cardNumber', 'typeText', 'manaCost', 'power', 'toughness', 'cardTypes', 'subTypes', 'superTypes', 'color', 'frameColor', 'rarity', 'isToken'];

/** My triggered abilities on the stack. */
export function myTriggers(stack: readonly CardView[], me: string | null): CardView[] {
  return stack.filter((card) => card.abilityType?.startsWith('TRIGGERED') && !!me && controllerOf(card) === me);
}

/** `order` puts its first trigger on the stack first, so the last one resolves first. */
export function planTriggers(prompt: Prompt, order: readonly string[]): TriggerPlan {
  const cards = prompt.kind === 'target' ? prompt.cards ?? {} : {};
  return { picks: order.map((id) => ({ id, effect: cards[id] ? effectText(cards[id]) : id })) };
}

/**
 * The answer to `prompt` from the plan, and the plan left after it (null once the server stops asking).
 * Questions in between (the targets of a trigger just put on the stack) wait; a trigger-order question about other
 * triggers than planned, or a priority prompt, ends the plan.
 */
export function nextTriggerAnswer(plan: TriggerPlan, prompt: Prompt | null): { command: Command; plan: TriggerPlan | null } | 'wait' | 'mismatch' {
  if (!prompt || prompt.kind === 'priority') return 'mismatch';
  if (!isTriggerOrderPrompt(prompt)) return 'wait';
  const cards = prompt.cards ?? {};
  const open = new Set(prompt.targets);
  if (open.size !== plan.picks.length) return 'mismatch';
  const matched: string[] = [];
  for (const pick of plan.picks) {
    const id = open.has(pick.id) && cards[pick.id] && effectText(cards[pick.id]) === pick.effect
      ? pick.id
      : [...open].find((each) => cards[each] && effectText(cards[each]) === pick.effect);
    if (!id) return 'mismatch';
    open.delete(id);
    matched.push(id);
  }
  const rest = plan.picks.slice(1);
  return { command: { type: 'uuid', id: matched[0] }, plan: rest.length >= 2 ? { picks: rest } : null };
}
