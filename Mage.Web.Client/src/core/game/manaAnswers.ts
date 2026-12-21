import { withoutObjectIds } from './effectKey';
import { stripMarkup } from './prompt';

/** A deck's saved answer to "which mana ability?": tapping `source` to pay for `spell` uses `ability`. */
export interface ManaAnswer {
  source: string;
  spell: string;
  /** the ability's rules text, as manaAbilityText reads it */
  ability: string;
}

/** An ability choice's rules text without markup, object ids or the server's "1." numbering. */
export function manaAbilityText(text: string): string {
  return withoutObjectIds(stripMarkup(text)).replace(/^\d+\.\s*/, '').replace(/\s+/g, ' ').trim();
}

/** A mana ability whose mana can only be spent on some things ("Spend this mana only to cast Eldrazi spells"). */
export function isRestrictedAbility(text: string): boolean {
  return /spend this mana only/i.test(stripMarkup(text));
}

/** The choice the deck's saved answer picks for this source and spell, when one of the offered abilities is it. */
export function savedManaChoice(answers: readonly ManaAnswer[], source: string, spell: string, choices: { id: string; text: string }[]): string | null {
  const saved = answers.find((answer) => answer.source === source && answer.spell === spell);
  if (!saved) return null;
  return choices.find((choice) => manaAbilityText(choice.text) === saved.ability)?.id ?? null;
}

/** The answers with `answer` saved, in place of an earlier one for the same source and spell. */
export function withManaAnswer(answers: readonly ManaAnswer[], answer: ManaAnswer): ManaAnswer[] {
  return [...withoutManaAnswer(answers, answer.source, answer.spell), answer];
}

export function withoutManaAnswer(answers: readonly ManaAnswer[], source: string, spell: string): ManaAnswer[] {
  return answers.filter((answer) => answer.source !== source || answer.spell !== spell);
}
