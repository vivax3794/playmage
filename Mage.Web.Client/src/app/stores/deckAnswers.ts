import { create } from 'zustand';
import { withoutSituation } from '../../core/game/effectKey';
import { withManaAnswer, withoutManaAnswer, type ManaAnswer } from '../../core/game/manaAnswers';
import { withTriggerOrder } from '../../core/game/triggerOrder';
import { readJson, writeJson } from './persist';

const DECK_ANSWERS_KEY = 'playmat.deckAnswers';

interface SavedAnswers {
  /** deck id -> whether each source's restricted mana pays for each spell */
  mana: Record<string, ManaAnswer[]>;
  /** deck id -> its triggers by what they do (effectText), the first going on the stack first */
  triggers: Record<string, string[]>;
}

/** Answers the player saved for a deck, given for them in every game with it (Settings → Use saved deck answers). */
interface DeckAnswersState extends SavedAnswers {
  saveMana(deckId: string, answer: ManaAnswer): void;
  forgetMana(deckId: string, answer: ManaAnswer): void;
  /** takes in the order of a batch of triggers, as `withTriggerOrder` does */
  saveTriggers(deckId: string, batch: string[]): void;
  forgetTrigger(deckId: string, effect: string): void;
  /** moves a saved trigger one place earlier (-1) or later (1) */
  moveTrigger(deckId: string, effect: string, by: -1 | 1): void;
}

/** `lists` with `deckId`'s list replaced, and dropped once empty. */
function withList<T>(lists: Record<string, T[]>, deckId: string, list: T[]): Record<string, T[]> {
  const next = { ...lists };
  if (list.length > 0) next[deckId] = list;
  else delete next[deckId];
  return next;
}

export const useDeckAnswers = create<DeckAnswersState>((set, get) => {
  const save = (changed: Partial<SavedAnswers>) => {
    set(changed);
    const { mana, triggers } = get();
    writeJson<SavedAnswers>(DECK_ANSWERS_KEY, { mana, triggers });
  };
  const saved = readSaved();
  return {
    ...saved,
    saveMana: (deckId, answer) => save({ mana: withList(get().mana, deckId, withManaAnswer(get().mana[deckId] ?? [], answer)) }),
    forgetMana: (deckId, answer) => save({ mana: withList(get().mana, deckId, withoutManaAnswer(get().mana[deckId] ?? [], answer)) }),
    saveTriggers: (deckId, batch) => save({ triggers: withList(get().triggers, deckId, withTriggerOrder(get().triggers[deckId] ?? [], batch)) }),
    forgetTrigger: (deckId, effect) => save({ triggers: withList(get().triggers, deckId, (get().triggers[deckId] ?? []).filter((each) => each !== effect)) }),
    moveTrigger: (deckId, effect, by) => {
      const list = [...(get().triggers[deckId] ?? [])];
      const at = list.indexOf(effect);
      const to = at + by;
      if (at < 0 || to < 0 || to >= list.length) return;
      [list[at], list[to]] = [list[to], list[at]];
      save({ triggers: withList(get().triggers, deckId, list) });
    },
  };
});

function readSaved(): SavedAnswers {
  const stored = readJson<Partial<SavedAnswers>>(DECK_ANSWERS_KEY, {});
  const valid = (answer: Partial<ManaAnswer> | null) => typeof answer?.pays === 'boolean' && typeof answer.activating === 'boolean' && typeof answer.ability === 'string';
  const mana = Object.fromEntries(Object.entries(stored.mana ?? {})
    .map(([deckId, answers]) => [deckId, (Array.isArray(answers) ? answers : []).filter(valid)])
    .filter(([, answers]) => answers.length > 0));
  const triggers = Object.fromEntries(Object.entries(stored.triggers ?? {})
    .map(([deckId, effects]) => [deckId, [...new Set((Array.isArray(effects) ? effects : [])
      .filter((effect): effect is string => typeof effect === 'string')
      .map(withoutSituation))]])
    .filter(([, effects]) => effects.length > 0));
  return { mana, triggers };
}

const NONE: ManaAnswer[] = [];
const NO_TRIGGERS: string[] = [];

/** A deck's saved mana answers (a stable empty list for a deck without any). */
export function useDeckManaAnswers(deckId: string | null | undefined): ManaAnswer[] {
  return useDeckAnswers((state) => (deckId ? state.mana[deckId] : undefined) ?? NONE);
}

/** A deck's saved trigger order (a stable empty list for a deck without one). */
export function useDeckTriggerOrder(deckId: string | null | undefined): string[] {
  return useDeckAnswers((state) => (deckId ? state.triggers[deckId] : undefined) ?? NO_TRIGGERS);
}
