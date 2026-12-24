import { create } from 'zustand';
import { withoutSituation } from '../../core/game/effectKey';
import { withManaAnswer, withoutManaAnswer, type ManaAnswer } from '../../core/game/manaAnswers';
import { triggerSnapshot, withTriggerOrder } from '../../core/game/triggerOrder';
import type { CardView } from '../../protocol/generated/views';
import { readJson, writeJson } from './persist';

const DECK_ANSWERS_KEY = 'playmat.deckAnswers';
/** the most triggers kept per deck as suggestions for its order */
const MAX_SEEN = 100;

interface SavedAnswers {
  /** deck id -> whether each source's restricted mana pays for each spell */
  mana: Record<string, ManaAnswer[]>;
  /** deck id -> its triggers by what they do (effectText), the first going on the stack first */
  triggers: Record<string, string[]>;
  /** deck id -> the player's triggers seen in its games, by what they do, as drawn (triggerSnapshot) */
  seen: Record<string, Record<string, CardView>>;
}

/** Answers the player saved for a deck, given for them in every game with it (Settings → Use saved deck answers). */
interface DeckAnswersState extends SavedAnswers {
  saveMana(deckId: string, answer: ManaAnswer): void;
  forgetMana(deckId: string, answer: ManaAnswer): void;
  /** takes in the order of a batch of triggers, as `withTriggerOrder` does */
  saveTriggers(deckId: string, batch: string[]): void;
  setTriggerOrder(deckId: string, order: string[]): void;
  forgetTrigger(deckId: string, effect: string): void;
  /** moves a saved trigger one place earlier (-1) or later (1) */
  moveTrigger(deckId: string, effect: string, by: -1 | 1): void;
  /** keeps the player's triggers in a game of the deck, to suggest for its order */
  sawTriggers(deckId: string, cards: readonly CardView[]): void;
  /** forgets the seen triggers that aren't in the deck's order */
  forgetSeen(deckId: string): void;
}

/** `lists` with `deckId`'s entry replaced, and dropped once empty. */
function withEntry<T extends unknown[] | Record<string, unknown>>(lists: Record<string, T>, deckId: string, entry: T): Record<string, T> {
  const next = { ...lists };
  if (Object.keys(entry).length > 0) next[deckId] = entry;
  else delete next[deckId];
  return next;
}

export const useDeckAnswers = create<DeckAnswersState>((set, get) => {
  const save = (changed: Partial<SavedAnswers>) => {
    set(changed);
    const { mana, triggers, seen } = get();
    writeJson<SavedAnswers>(DECK_ANSWERS_KEY, { mana, triggers, seen });
  };
  const order = (deckId: string, list: string[]) => save({ triggers: withEntry(get().triggers, deckId, list) });
  return {
    ...readSaved(),
    saveMana: (deckId, answer) => save({ mana: withEntry(get().mana, deckId, withManaAnswer(get().mana[deckId] ?? [], answer)) }),
    forgetMana: (deckId, answer) => save({ mana: withEntry(get().mana, deckId, withoutManaAnswer(get().mana[deckId] ?? [], answer)) }),
    saveTriggers: (deckId, batch) => order(deckId, withTriggerOrder(get().triggers[deckId] ?? [], batch)),
    setTriggerOrder: (deckId, list) => order(deckId, [...new Set(list)]),
    forgetTrigger: (deckId, effect) => order(deckId, (get().triggers[deckId] ?? []).filter((each) => each !== effect)),
    moveTrigger: (deckId, effect, by) => {
      const list = [...(get().triggers[deckId] ?? [])];
      const at = list.indexOf(effect);
      const to = at + by;
      if (at < 0 || to < 0 || to >= list.length) return;
      [list[at], list[to]] = [list[to], list[at]];
      order(deckId, list);
    },
    sawTriggers: (deckId, cards) => {
      const known = get().seen[deckId] ?? {};
      const fresh = cards.map(triggerSnapshot).filter((card) => card.id && !known[card.id]);
      if (fresh.length === 0) return;
      const entries = [...Object.entries(known), ...fresh.map((card): [string, CardView] => [card.id!, card])].slice(-MAX_SEEN);
      save({ seen: withEntry(get().seen, deckId, Object.fromEntries(entries)) });
    },
    forgetSeen: (deckId) => {
      const kept = new Set(get().triggers[deckId] ?? []);
      const left = Object.fromEntries(Object.entries(get().seen[deckId] ?? {}).filter(([effect]) => kept.has(effect)));
      save({ seen: withEntry(get().seen, deckId, left) });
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
  const seen = Object.fromEntries(Object.entries(stored.seen ?? {})
    .map(([deckId, cards]) => [deckId, Object.fromEntries(Object.entries(cards && typeof cards === 'object' ? cards : {})
      .filter(([, card]) => !!card && typeof card === 'object'))])
    .filter(([, cards]) => Object.keys(cards).length > 0));
  return { mana, triggers, seen };
}

const NONE: ManaAnswer[] = [];
const NO_TRIGGERS: string[] = [];
const NOTHING_SEEN: Record<string, CardView> = {};

/** A deck's saved mana answers (a stable empty list for a deck without any). */
export function useDeckManaAnswers(deckId: string | null | undefined): ManaAnswer[] {
  return useDeckAnswers((state) => (deckId ? state.mana[deckId] : undefined) ?? NONE);
}

/** A deck's saved trigger order (a stable empty list for a deck without one). */
export function useDeckTriggerOrder(deckId: string | null | undefined): string[] {
  return useDeckAnswers((state) => (deckId ? state.triggers[deckId] : undefined) ?? NO_TRIGGERS);
}

/** The player's triggers seen in a deck's games, by what they do. */
export function useDeckSeenTriggers(deckId: string | null | undefined): Record<string, CardView> {
  return useDeckAnswers((state) => (deckId ? state.seen[deckId] : undefined) ?? NOTHING_SEEN);
}
