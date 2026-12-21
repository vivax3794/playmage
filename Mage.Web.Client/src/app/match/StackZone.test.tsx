import { render, screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { StackZone } from './StackZone';

const spell = (id: string, name: string) => ({ id, cardId: id, name, expansionSetCode: 'OGW', cardNumber: '1' } as CardView);

describe('StackZone', () => {
  test('lists the oldest object first and the one that resolves next last', () => {
    // items come top of the stack first
    const items = [spell('c', 'Warping Wail'), spell('b', "Kozilek's Command"), spell('a', 'Ornithopter')];
    render(<StackZone items={items} clickable={new Set()} selected={new Set()} sleeveOf={() => ''} onClick={vi.fn()} originOf={() => undefined} />);
    const names = within(screen.getByRole('list')).getAllByRole('listitem').map((item) => item.getAttribute('aria-label'));
    expect(names).toEqual(['Ornithopter', "Kozilek's Command", 'Warping Wail, resolves next']);
  });
});
