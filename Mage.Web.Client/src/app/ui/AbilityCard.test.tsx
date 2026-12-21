import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { AbilityCard } from './AbilityCard';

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

  test('prints a plain card for a source with no printing', () => {
    render(<AbilityCard ability={trigger({ name: 'Emblem Jace' })} />);
    expect(screen.getByText('Emblem Jace')).toBeTruthy();
    expect(screen.getByText(/target opponent reveals their hand/)).toBeTruthy();
  });
});
