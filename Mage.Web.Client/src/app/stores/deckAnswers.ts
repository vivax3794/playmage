import { create } from 'zustand';
import { withManaAnswer, withoutManaAnswer, type ManaAnswer } from '../../core/game/manaAnswers';
import { readJson, writeJson } from './persist';

const DECK_ANSWERS_KEY = 'playmat.deckAnswers';

interface SavedAnswers {
  /** deck id -> whether each source's restricted mana pays for each spell */
  mana: Record<string, ManaAnswer[]>;
}

/** Answers the player saved for a deck, given for them in every game with it (Settings → Use saved deck answers). */
interface DeckAnswersState extends SavedAnswers {
  saveMana(deckId: string, answer: ManaAnswer): void;
  forgetMana(deckId: string, answer: ManaAnswer): void;
}

export const useDeckAnswers = create<DeckAnswersState>((set, get) => {
  const save = (mana: SavedAnswers['mana']) => {
    set({ mana });
    writeJson<SavedAnswers>(DECK_ANSWERS_KEY, { mana });
  };
  return {
    mana: readSavedMana(),
    saveMana: (deckId, answer) => save({ ...get().mana, [deckId]: withManaAnswer(get().mana[deckId] ?? [], answer) }),
    forgetMana: (deckId, answer) => {
      const left = withoutManaAnswer(get().mana[deckId] ?? [], answer);
      const mana = { ...get().mana };
      if (left.length > 0) mana[deckId] = left;
      else delete mana[deckId];
      save(mana);
    },
  };
});

function readSavedMana(): SavedAnswers['mana'] {
  const stored = readJson<Partial<SavedAnswers>>(DECK_ANSWERS_KEY, {}).mana ?? {};
  const valid = (answer: Partial<ManaAnswer> | null) => typeof answer?.pays === 'boolean' && typeof answer.activating === 'boolean' && typeof answer.ability === 'string';
  return Object.fromEntries(Object.entries(stored)
    .map(([deckId, answers]) => [deckId, (Array.isArray(answers) ? answers : []).filter(valid)])
    .filter(([, answers]) => answers.length > 0));
}

const NONE: ManaAnswer[] = [];

/** A deck's saved mana answers (a stable empty list for a deck without any). */
export function useDeckManaAnswers(deckId: string | null | undefined): ManaAnswer[] {
  return useDeckAnswers((state) => (deckId ? state.mana[deckId] : undefined) ?? NONE);
}
