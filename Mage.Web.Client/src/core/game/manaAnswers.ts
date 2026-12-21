import { stripMarkup } from './prompt';

/** What a deck's games learned about a source's restricted mana: whether it pays for casting `spell`, or for activating its abilities. */
export interface ManaAnswer {
  source: string;
  /** the restricted ability, as its rules text reads (to show; answers match on source and spell) */
  ability: string;
  spell: string;
  activating: boolean;
  pays: boolean;
}

/** An ability choice's rules text without markup or the server's "1." numbering. */
export function abilityText(text: string): string {
  return stripMarkup(text).replace(/^\d+\.\s*/, '').trim();
}

const sameUse = (a: Pick<ManaAnswer, 'source' | 'spell' | 'activating'>, b: Pick<ManaAnswer, 'source' | 'spell' | 'activating'>) =>
  a.source === b.source && a.spell === b.spell && a.activating === b.activating;

/** A mana ability whose mana can only be spent on some things ("Spend this mana only to cast Eldrazi spells"). */
export function isRestrictedAbility(text: string): boolean {
  return /spend this mana only/i.test(stripMarkup(text));
}

/** The one restricted mana ability among the offered ones; null when there is none or more than one. */
export function restrictedChoice<T extends { text: string }>(choices: readonly T[]): T | null {
  const restricted = choices.filter((choice) => isRestrictedAbility(choice.text));
  return restricted.length === 1 ? restricted[0] : null;
}

/** Whether the source's restricted mana pays for casting the spell (or activating it), as far as the deck's games learned. */
export function savedPays(answers: readonly ManaAnswer[], use: Pick<ManaAnswer, 'source' | 'spell' | 'activating'>): boolean | null {
  return answers.find((answer) => sameUse(answer, use))?.pays ?? null;
}

/** The answers with `answer` saved, in place of an earlier one for the same source, spell and use. */
export function withManaAnswer(answers: readonly ManaAnswer[], answer: ManaAnswer): ManaAnswer[] {
  return [...withoutManaAnswer(answers, answer), answer];
}

export function withoutManaAnswer(answers: readonly ManaAnswer[], use: Pick<ManaAnswer, 'source' | 'spell' | 'activating'>): ManaAnswer[] {
  return answers.filter((answer) => !sameUse(answer, use));
}
