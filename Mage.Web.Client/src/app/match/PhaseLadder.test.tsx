// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, useSettings } from '../stores/settings';
import { PhaseLadder } from './PhaseLadder';

describe('PhaseLadder stops', () => {
  beforeEach(() => useSettings.setState({ settings: DEFAULT_SETTINGS, fullControl: false }));
  afterEach(cleanup);

  test('each stop sits after its step, named by the steps on either side', () => {
    render(<PhaseLadder step="PRECOMBAT_MAIN" myTurn turn={3} />);
    const steps = [...document.querySelectorAll('nav ol > li')];
    expect(steps[0].textContent).toBe('Upkeep');
    expect(steps[0].querySelector('button')?.getAttribute('aria-label')).toBe('Stop between upkeep and draw on your turn');
    expect(steps[5].querySelector('button')?.getAttribute('aria-label')).toBe('Stop between block and damage on your turn, once creatures attack');
    expect(steps[8].querySelector('button')?.getAttribute('aria-label')).toBe('Stop between end and the next turn on your turn');
    // the step names themselves are not buttons: only the stops toggle
    expect(steps.every((step) => step.querySelectorAll('button').length === 1)).toBe(true);
  });

  test('a stop toggles its own setting for the side whose turn it is', () => {
    render(<PhaseLadder step="DECLARE_BLOCKERS" myTurn={false} turn={4} />);
    const blockers = screen.getByRole('button', { name: "Stop between block and damage on the opponent's turn, once creatures attack" });
    expect(blockers.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(blockers);
    expect(useSettings.getState().settings.combatStops.opponentTurn.blockers).toBe(true);
    expect(useSettings.getState().settings.combatStops.yourTurn.blockers).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: "Stop between upkeep and draw on the opponent's turn" }));
    expect(useSettings.getState().settings.stops.opponentTurn?.upkeep).toBe(true);
  });
});
