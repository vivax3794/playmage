import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { useDeckAnswers } from '../stores/deckAnswers';
import { SavedAnswersDialog } from './SavedAnswersDialog';

const SPAWN = 'Glaring Fleshraker: Whenever you cast a colorless spell, create a 0/1 Eldrazi Spawn token.';
const COPY = 'Echoes of Eternity: Whenever you cast a colorless spell, copy it.';
const DRAW = 'Ugin\'s Mastery: Whenever you cast a colorless creature spell, manifest the top card of your library.';
const seen = (effect: string) => ({ id: effect, name: 'Ability', rules: [effect.split(': ')[1]], sourceCard: { name: effect.split(': ')[0] } }) as unknown as CardView;

describe('SavedAnswersDialog', () => {
  beforeEach(() => useDeckAnswers.setState({
    mana: {},
    triggers: { deck: [SPAWN, COPY] },
    seen: { deck: { [SPAWN]: seen(SPAWN), [COPY]: seen(COPY), [DRAW]: seen(DRAW) } },
  }));

  it('reorders the deck\'s triggers and adds the ones its games have shown', () => {
    render(<SavedAnswersDialog open onOpenChange={() => undefined} deckId="deck" />);
    expect(screen.getByRole('button', { name: `Move ${SPAWN} left` })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: `Move ${COPY} left` }));
    expect(useDeckAnswers.getState().triggers.deck).toEqual([COPY, SPAWN]);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${DRAW.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')}, 1 of 1`) }));
    expect(useDeckAnswers.getState().triggers.deck).toEqual([COPY, SPAWN, DRAW]);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${COPY.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')}, 1 of 3`) }));
    expect(useDeckAnswers.getState().triggers.deck).toEqual([SPAWN, DRAW]);
  });

  it('forgets the seen triggers that aren\'t in the order', () => {
    render(<SavedAnswersDialog open onOpenChange={() => undefined} deckId="deck" />);
    fireEvent.click(screen.getByRole('button', { name: 'Forget the ones seen' }));
    expect(Object.keys(useDeckAnswers.getState().seen.deck)).toEqual([SPAWN, COPY]);
  });
});
