import { useEffect } from 'react';
import { isStackAbility } from '../../core/game/cards';
import type { ScenarioCaptures } from '../../core/headless/scenarioRunner';
import type { CardView } from '../../protocol/generated/views';
import { SavedAnswersDialog } from '../decks/SavedAnswersDialog';
import { useDeckAnswers } from '../stores/deckAnswers';

/**
 * Dev builds only (/dev/saved-answers): a deck's Saved answers, seeded with every triggered ability the board
 * scenarios saw (core/headless/boardScenarios.ts), the first few of them already in the deck's order.
 */

const DECK = 'dev-saved-answers';

const CAPTURES = import.meta.glob<ScenarioCaptures>('./captures/*.json', { import: 'default', eager: true });

function triggers(): CardView[] {
  const cards = Object.values(CAPTURES).flatMap((scenario) => scenario.captures.flatMap((capture) => {
    const question = (capture.question?.data as { cardsView1?: Record<string, CardView> } | undefined)?.cardsView1 ?? {};
    return [...Object.values(capture.view.stack ?? {}), ...Object.values(question)];
  }));
  return cards.filter((card) => isStackAbility(card) && card.abilityType === 'TRIGGERED_NONMANA');
}

export function SavedAnswersScene() {
  useEffect(() => {
    const store = useDeckAnswers.getState();
    store.forgetSeen(DECK);
    store.sawTriggers(DECK, triggers());
    const seen = Object.keys(useDeckAnswers.getState().seen[DECK] ?? {});
    store.setTriggerOrder(DECK, seen.slice(0, 3));
  }, []);
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0d1716' }}>
      <SavedAnswersDialog open onOpenChange={() => undefined} deckId={DECK} />
    </div>
  );
}
