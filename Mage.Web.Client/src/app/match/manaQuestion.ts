import { create } from 'zustand';

/** Auto-pay tapped `source` for `spell` and left the server's "which mana ability?" question to the player. */
export interface ManaQuestion {
  source: string;
  spell: string;
}

interface ManaQuestionState {
  question: ManaQuestion | null;
  /** the player cancelled the spell from the question: auto-pay cancels the payment the server goes back to */
  cancelling: boolean;
}

export const useManaQuestion = create<ManaQuestionState>(() => ({ question: null, cancelling: false }));
