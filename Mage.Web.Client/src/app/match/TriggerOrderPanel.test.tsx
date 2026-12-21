import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { TriggerOrderPanel } from './TriggerOrderPanel';

const ability = (id: string, source: string, rule: string) => ({ id, name: 'Ability', sourceName: source, rules: [rule] }) as CardView;
const SPAWN = 'Whenever you cast a colorless spell, create a 0/1 Eldrazi Spawn token.';
const cards = {
  a: ability('a', 'Glaring Fleshraker', SPAWN),
  b: ability('b', 'Echoes of Eternity', 'Whenever you cast a colorless spell, copy it.'),
  c: ability('c', 'Glaring Fleshraker', SPAWN),
};

function panel(canRemember = false) {
  const onConfirm = vi.fn();
  render(<TriggerOrderPanel ids={['a', 'b', 'c']} cards={cards} sleeve="" peeking={false} onPeekChange={() => undefined} onConfirm={onConfirm} canRemember={canRemember} />);
  return onConfirm;
}

describe('TriggerOrderPanel', () => {
  it('moves identical triggers as one card and puts every copy on the stack in its place', () => {
    const onConfirm = panel();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: `Move Glaring Fleshraker: ${SPAWN} (2 copies) right` }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConfirm).toHaveBeenCalledWith(['b', 'a', 'c'], false);
  });

  it('splits the copies to order them one by one', () => {
    const onConfirm = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Group identical' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getAllByRole('button', { name: /^Move Glaring Fleshraker.* left$/ })[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConfirm).toHaveBeenCalledWith(['a', 'c', 'b'], false);
  });

  it('saves the order for the deck unless the player unticks it', () => {
    const onConfirm = panel(true);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConfirm).toHaveBeenLastCalledWith(['a', 'c', 'b'], true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Remember this order for the deck' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onConfirm).toHaveBeenLastCalledWith(['a', 'c', 'b'], false);
  });
});
