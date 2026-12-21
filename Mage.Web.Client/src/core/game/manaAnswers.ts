import { stripMarkup } from './prompt';

/** What a deck's games learned about a source's restricted mana: whether it pays for `spell`. */
export interface ManaAnswer {
  source: string;
  spell: string;
  pays: boolean;
}

/** A mana ability whose mana can only be spent on some things ("Spend this mana only to cast Eldrazi spells"). */
export function isRestrictedAbility(text: string): boolean {
  return /spend this mana only/i.test(stripMarkup(text));
}

/** How much mana one "…: Add …" ability makes: "Add {C}{C}" two, "Add {W} or {U}" and "any color" one. */
export function manaAdded(text: string): number {
  const clause = stripMarkup(text).match(/Add ([^.]*)/i)?.[1] ?? '';
  const symbols = clause.match(/\{[WUBRGC]\}/g) ?? [];
  return symbols.length > 1 && !/\bor\b/i.test(clause) ? symbols.length : 1;
}

/** The one restricted mana ability among the offered ones; null when there is none or more than one. */
export function restrictedChoice<T extends { text: string }>(choices: readonly T[]): T | null {
  const restricted = choices.filter((choice) => isRestrictedAbility(choice.text));
  return restricted.length === 1 ? restricted[0] : null;
}

/**
 * How auto-pay plans a source with restricted mana when paying for a spell: the mana it makes for it, and whether it
 * is tapped as early as a plain land. Mana that pays makes it the best source; mana that doesn't leaves a late
 * one-mana land; while unknown it goes first at its most, so a failed try cancels before anything else is tapped.
 * Null for a source without restricted mana.
 */
export function restrictedPlan(rules: readonly string[], pays: boolean | null): { amount: number; early: boolean } | null {
  const mana = rules.filter((rule) => /:\s*Add\b/i.test(stripMarkup(rule)));
  const restricted = mana.filter(isRestrictedAbility);
  if (restricted.length === 0) return null;
  if (pays === false) return { amount: Math.max(1, ...mana.filter((rule) => !isRestrictedAbility(rule)).map(manaAdded)), early: false };
  return { amount: Math.max(...restricted.map(manaAdded)), early: true };
}

/** Whether the source's restricted mana pays for the spell, as far as the deck's games learned. */
export function savedPays(answers: readonly ManaAnswer[], source: string, spell: string): boolean | null {
  return answers.find((answer) => answer.source === source && answer.spell === spell)?.pays ?? null;
}

/** The answers with `answer` saved, in place of an earlier one for the same source and spell. */
export function withManaAnswer(answers: readonly ManaAnswer[], answer: ManaAnswer): ManaAnswer[] {
  return [...withoutManaAnswer(answers, answer.source, answer.spell), answer];
}

export function withoutManaAnswer(answers: readonly ManaAnswer[], source: string, spell: string): ManaAnswer[] {
  return answers.filter((answer) => answer.source !== source || answer.spell !== spell);
}
