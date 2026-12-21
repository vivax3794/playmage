import { create } from 'zustand';
import { addRule, clearRules, removeRule, type AutoRule, type AutoRuleKind } from '../../core/game/autoAnswer';

/**
 * The standing answers the player set in each game, as the client remembers them. The server keeps the real ones
 * for the game's lifetime; this list exists to show them in the match UI and Settings and reset them.
 */
interface AutoAnswersState {
  rules: AutoRule[];
  remember(rule: AutoRule): void;
  forgetOne(gameId: string, kind: AutoRuleKind, label: string): void;
  forget(gameId: string, kind: AutoRuleKind): void;
  forgetGame(gameId: string): void;
}

export const useAutoAnswers = create<AutoAnswersState>((set) => ({
  rules: [],
  remember: (rule) => set((state) => ({ rules: addRule(state.rules, rule) })),
  forgetOne: (gameId, kind, label) => set((state) => ({ rules: removeRule(state.rules, gameId, kind, label) })),
  forget: (gameId, kind) => set((state) => ({ rules: clearRules(state.rules, gameId, kind) })),
  forgetGame: (gameId) => set((state) => ({ rules: state.rules.filter((rule) => rule.gameId !== gameId) })),
}));
