import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { AbilityCard, ChosenModesText } from './AbilityCard';

const trigger = (source: Record<string, string>) => ({
  id: 'a1',
  name: 'Ability',
  abilityType: 'TRIGGERED_NONMANA',
  rules: ['When Thought-Knot Seer enters, target opponent reveals their hand.'],
  sourceCard: source,
}) as unknown as CardView;

describe('AbilityCard', () => {
  test('prints the ability over its source card', () => {
    render(<AbilityCard ability={trigger({ name: 'Thought-Knot Seer', typeText: 'Creature — Eldrazi', expansionSetCode: 'OGW', cardNumber: '9' })} />);
    // the source's own card: its type line (drawn while its picture loads), with the ability's text over it
    expect(screen.getByText('Creature — Eldrazi')).toBeTruthy();
    expect(screen.getByText(/target opponent reveals their hand/)).toBeTruthy();
    expect(screen.getByText('Triggered ability')).toBeTruthy();
  });

  test('shows only the chosen modes of a modal spell or ability', () => {
    const command = {
      id: 's1', name: "Kozilek's Command", expansionSetCode: 'OGW', cardNumber: '4',
      rules: ['Choose two —', 'Chosen mode: Target player creates two 0/1 Eldrazi Scion tokens.', 'Chosen mode: Target player scries 4.'],
    } as unknown as CardView;
    render(<ChosenModesText spell={command} />);
    expect(screen.getByText('Chosen modes')).toBeTruthy();
    expect(screen.getByText(/scries 4/)).toBeTruthy();
    expect(screen.queryByText(/Choose two/)).toBeNull();
  });

  test('draws nothing over a spell with no chosen modes', () => {
    const { container } = render(<ChosenModesText spell={{ id: 's2', name: 'Ornithopter', rules: ['Flying'] } as CardView} />);
    expect(container.textContent).toBe('');
  });

  test('prints a plain card for a source with no printing', () => {
    render(<AbilityCard ability={trigger({ name: 'Emblem Jace' })} />);
    expect(screen.getByText('Emblem Jace')).toBeTruthy();
    expect(screen.getByText(/target opponent reveals their hand/)).toBeTruthy();
  });
});
