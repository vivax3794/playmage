import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { LibraryOrderPanel } from './LibraryOrderPanel';

const cards = Object.fromEntries(['Ponder', 'Island', 'Bolt'].map((name) => [name, { id: name, name } as CardView]));

function panel(ask: Parameters<typeof LibraryOrderPanel>[0]['ask']) {
  const onConfirm = vi.fn();
  render(<LibraryOrderPanel ask={ask} cards={cards} sleeve="" peeking={false} onPeekChange={() => undefined} onConfirm={onConfirm} />);
  return onConfirm;
}

describe('LibraryOrderPanel', () => {
  it('lays the cards out deepest first, so Done alone keeps them as they lie', () => {
    const onConfirm = panel({ kind: 'split', aside: 'bottom', cards: ['Ponder', 'Island', 'Bolt'] });
    expect(screen.getByRole('button', { name: /^Ponder, 3 of 3/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConfirm).toHaveBeenCalledWith(['Ponder', 'Island', 'Bolt'], []);
  });

  it('scry: a click sends a card to the bottom pile, the arrows reorder, Done gives both piles top first', () => {
    const onConfirm = panel({ kind: 'split', aside: 'bottom', cards: ['Ponder', 'Island', 'Bolt'] });
    fireEvent.click(screen.getByRole('button', { name: /^Island, 2 of 3/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Ponder left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConfirm).toHaveBeenCalledWith(['Bolt', 'Ponder'], ['Island']);
  });

  it('a pile put back in any order: one row, no moving between piles', () => {
    const onConfirm = panel({ kind: 'order', pile: 'top', cards: ['Ponder', 'Island', 'Bolt'] });
    expect(screen.getAllByRole('region')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ponder, 3 of 3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Ponder left' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConfirm).toHaveBeenCalledWith(['Island', 'Ponder', 'Bolt'], []);
  });
});
