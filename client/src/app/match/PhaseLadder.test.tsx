// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS, useSettings } from '../stores/settings';
import { PhaseLadder } from './PhaseLadder';

const side = (name: 'theirs' | 'yours' | 'watch') => document.querySelector(`nav [data-side="${name}"]`);
const steps = (name: 'theirs' | 'yours' | 'watch') => [...(side(name)?.querySelectorAll('li:not([aria-hidden])') ?? [])];

describe('PhaseLadder stops', () => {
  beforeEach(() => useSettings.setState({ settings: DEFAULT_SETTINGS, fullControl: false }));
  afterEach(cleanup);

  test("both turns show, mirrored, with the current step lit only on the side whose turn it is", () => {
    render(<PhaseLadder step="PRECOMBAT_MAIN" myTurn turn={3} />);
    expect(steps('theirs')).toHaveLength(9);
    expect(steps('yours')).toHaveLength(9);
    expect(side('yours')?.querySelector('[aria-current="step"]')?.textContent).toBe('Main');
    expect(side('theirs')?.querySelector('[aria-current="step"]')).toBeNull();
  });

  test('each stop sits after its step, named by the steps on either side', () => {
    render(<PhaseLadder step="PRECOMBAT_MAIN" myTurn turn={3} />);
    const yours = steps('yours');
    expect(yours[0].textContent).toBe('Upkeep');
    expect(yours[0].querySelector('button')?.getAttribute('aria-label')).toBe('Stop between upkeep and draw on your turn');
    expect(yours[5].querySelector('button')?.getAttribute('aria-label')).toBe('Stop between block and damage on your turn, once creatures attack');
    expect(yours[8].querySelector('button')?.getAttribute('aria-label')).toBe('Stop between end and the next turn on your turn');
    // the step names themselves are not buttons: only the stops toggle
    expect(yours.every((step) => step.querySelectorAll('button').length === 1)).toBe(true);
  });

  test("the other player's stops can be set during your turn", () => {
    render(<PhaseLadder step="DECLARE_BLOCKERS" myTurn turn={4} />);
    const blockers = screen.getByRole('button', { name: "Stop between block and damage on the opponent's turn, once creatures attack" });
    expect(blockers.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(blockers);
    expect(useSettings.getState().settings.combatStops.opponentTurn.blockers).toBe(true);
    expect(useSettings.getState().settings.combatStops.yourTurn.blockers).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Stop between upkeep and draw on your turn' }));
    expect(useSettings.getState().settings.stops.yourTurn?.upkeep).toBe(true);
    expect(useSettings.getState().settings.stops.opponentTurn?.upkeep).toBeFalsy();
  });

  test('with both turns off, only the turn being played shows', () => {
    useSettings.setState({ settings: { ...DEFAULT_SETTINGS, ladderBothTurns: false } });
    render(<PhaseLadder step="DRAW" myTurn={false} turn={4} />);
    expect(side('yours')).toBeNull();
    expect(steps('theirs')).toHaveLength(9);
    expect(screen.getByRole('button', { name: "Stop between draw and main on the opponent's turn" })).toBeTruthy();
  });

  test('a spectator sees the turn and no stops', () => {
    render(<PhaseLadder step="DRAW" myTurn={false} turn={4} activeName="Alice" />);
    expect(steps('watch')).toHaveLength(9);
    expect(document.querySelectorAll('nav button')).toHaveLength(0);
  });
});
