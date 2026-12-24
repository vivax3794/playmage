import { create } from 'zustand';
import type { ManaAnswer } from '../../core/game/manaAnswers';

/** Auto-pay tapped a source with restricted mana for a spell or ability and left "which mana ability?" to the player. */
export type ManaQuestion = Omit<ManaAnswer, 'pays'>;

interface ManaQuestionState {
  question: ManaQuestion | null;
  /** the player cancelled the spell from the question: auto-pay cancels the payment the server goes back to */
  cancelling: boolean;
}

export const useManaQuestion = create<ManaQuestionState>(() => ({ question: null, cancelling: false }));
