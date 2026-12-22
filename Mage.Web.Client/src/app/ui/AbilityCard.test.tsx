import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { CardView } from '../../protocol/generated/views';
import { AbilityCard, ModesCard } from './AbilityCard';

const trigger = (source: Record<string, string>) => ({
  id: 'a1',
  name: 'Ability',
  abilityType: 'TRIGGERED_NONMANA',
  rules: ['When Thought-Knot Seer enters, target opponent reveals their hand.'],
  sourceCard: source,
}) as unknown as CardView;

describe('AbilityCard', () => {
  test("writes the source's name, the kind of ability and its text over the source's art", () => {
    const { container } = render(<AbilityCard ability={trigger({ name: 'Thought-Knot Seer', expansionSetCode: 'OGW', cardNumber: '9' })} />);
    // the battlefield's face of the source: its art in a rim of its colour
    expect(container.querySelector('[data-compact]')).toBeTruthy();
    expect(screen.getAllByText('Thought-Knot Seer').length).toBeGreaterThan(0);
    expect(screen.getByText('Triggered ability')).toBeTruthy();
    expect(screen.getByText(/target opponent reveals their hand/)).toBeTruthy();
  });

  test('sets a loyalty cost apart, as the card prints it', () => {
    const minus = { ...trigger({ name: 'Garruk Wildspeaker', expansionSetCode: 'M10', cardNumber: '183' }), abilityType: 'ACTIVATED_NONMANA', rules: ['-1: Create a 3/3 green Beast creature token.'] } as unknown as CardView;
    const { container } = render(<AbilityCard ability={minus} />);
    expect(container.querySelector('[class*="loyalty"]')?.textContent).toMatch(/1/);
    expect(screen.getByText('Activated ability')).toBeTruthy();
  });

  test('shows only the chosen modes of a modal spell or ability', () => {
    const command = {
      id: 's1', name: "Kozilek's Command", expansionSetCode: 'OGW', cardNumber: '4',
      rules: ['Choose two —', 'Chosen mode: Target player creates two 0/1 Eldrazi Scion tokens.', 'Chosen mode: Target player scries 4.'],
    } as unknown as CardView;
    const { container } = render(<ModesCard spell={command} />);
    expect(container.querySelector('[data-compact]')).toBeTruthy();
    expect(screen.getAllByText("Kozilek's Command").length).toBeGreaterThan(0);
    expect(screen.getByText('Chosen modes')).toBeTruthy();
    expect(container.textContent).toContain('scries 4');
    expect(container.textContent).not.toContain('Choose two');
  });

  test('prints a plain card for a source with no printing', () => {
    render(<AbilityCard ability={trigger({ name: 'Emblem Jace' })} />);
    expect(screen.getByText('Emblem Jace')).toBeTruthy();
    expect(screen.getByText(/target opponent reveals their hand/)).toBeTruthy();
  });
});
