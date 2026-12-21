import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useDeckAnswers } from '../stores/deckAnswers';
import { SavedAnswersDialog } from './SavedAnswersDialog';

const SPAWN = 'Glaring Fleshraker: Whenever you cast a colorless spell, create a 0/1 Eldrazi Spawn token.';
const COPY = 'Echoes of Eternity: Whenever you cast a colorless spell, copy it.';

describe('SavedAnswersDialog', () => {
  beforeEach(() => useDeckAnswers.setState({ mana: {}, triggers: { deck: [SPAWN, COPY] } }));

  it('reorders and forgets the deck\'s saved triggers', () => {
    render(<SavedAnswersDialog open onOpenChange={() => undefined} deckId="deck" />);
    expect(screen.getByRole('button', { name: `Move ${SPAWN} earlier` })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: `Move ${COPY} earlier` }));
    expect(useDeckAnswers.getState().triggers.deck).toEqual([COPY, SPAWN]);
    fireEvent.click(screen.getByRole('button', { name: `Forget the place of ${COPY}` }));
    expect(useDeckAnswers.getState().triggers.deck).toEqual([SPAWN]);
  });
});
