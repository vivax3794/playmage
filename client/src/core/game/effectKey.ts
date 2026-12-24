import type { CardView, StackAbilityView } from '../../protocol/generated/views';
import { stripMarkup } from './prompt';

/**
 * Abilities shown as cards (trigger-order choices, abilities on the stack) are told apart by what they do, not by
 * object ids. The Java server names every ability "Ability" and carries its source in `sourceName`/`sourceCard`; the
 * Rust host fills `name` with the source's name as well.
 */

type AbilityLike = StackAbilityView & { sourceName?: string };

/** XMage writes objects in text as "Name [1a2]"; the bracketed id differs between copies. */
const OBJECT_ID_TOKEN = /\s*\[[0-9a-f]{3,}\]/gi;

export function withoutObjectIds(text: string): string {
  return text.replace(OBJECT_ID_TOKEN, '');
}

export function isAbilityView(card: CardView): boolean {
  const ability = card as AbilityLike;
  return ability.sourceName !== undefined || ability.sourceCard !== undefined || card.name === 'Ability';
}

/** The name of the object an ability comes from, or null when the view doesn't say. */
export function abilitySourceName(card: CardView): string | null {
  const ability = card as AbilityLike;
  const name = ability.sourceName ?? ability.sourceCard?.name ?? (card.name !== 'Ability' ? card.name : undefined);
  return name?.trim() || null;
}

/**
 * "Glaring Fleshraker: Whenever you cast a colorless spell, create a 0/1 Eldrazi Spawn token." Copies of one ability,
 * on tokens or other copies of the card, share it; different abilities, even from one source, don't.
 */
export function effectText(card: CardView): string {
  const source = abilitySourceName(card);
  const lines = (card.rules ?? []).map(stripMarkup).filter((line) => !SITUATION_LINE.test(line.trim()));
  const rules = withoutObjectIds(lines.join(' ').replace(/\{this\}/gi, source ?? 'this'))
    .replace(/\s+/g, ' ')
    .trim();
  return source ? `${source}: ${rules}` : rules;
}

/**
 * Lines both servers add to an ability on the stack about this one time it triggered ("Related objects: [Ornithopter]",
 * the spell that triggered it): not part of what the ability does.
 */
const SITUATION_LINE = /^(?:Related objects|Target on stack):/i;

/** A saved effect text from before situation lines were left out, with them cut off. */
export function withoutSituation(effect: string): string {
  return effect.replace(/\s*\b(?:Related objects|Target on stack):.*$/i, '').trim();
}
