// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { registerMessages } from '../i18n';
import settingsMessages from '../i18n/en/settings';
import { DEFAULT_SETTINGS, useSettings } from '../stores/settings';
import { StopsSettingsTab } from './StopsSettingsTab';

registerMessages(settingsMessages);

describe('StopsSettingsTab', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettings.setState({ settings: DEFAULT_SETTINGS });
  });

  afterEach(cleanup);

  test('lists the combat stops in turn order, beside the steps, and toggles them per side', () => {
    render(<StopsSettingsTab />);
    const rows = screen.getAllByRole('row').slice(1).map((row) => row.querySelector('th')?.textContent);
    expect(rows).toEqual([
      'Upkeep → Draw', 'Draw → First main', 'First main → Combat', 'Combat → Attackers', 'Attackers → Blockers',
      'Blockers → Damage', 'Damage → Second main', 'Second main → End step', 'End step → Next turn',
    ]);

    fireEvent.click(screen.getByRole('switch', { name: 'Blockers → Damage, your turn' }));
    expect(useSettings.getState().settings.combatStops.yourTurn.blockers).toBe(true);
    expect(useSettings.getState().settings.combatStops.opponentTurn.blockers).toBe(false);

    fireEvent.click(screen.getByRole('switch', { name: "Upkeep → Draw, opponent's turn" }));
    expect(useSettings.getState().settings.stops.opponentTurn?.upkeep).toBe(true);
  });

  test("stops by default at both players' mains and combat, and the opponent's end step", () => {
    const { yourTurn, opponentTurn } = DEFAULT_SETTINGS.stops;
    for (const side of [yourTurn, opponentTurn]) {
      expect([side?.main1, side?.beforeCombat, side?.endOfCombat, side?.main2]).toEqual([true, true, true, true]);
      expect([side?.upkeep, side?.draw]).toEqual([false, false]);
    }
    expect([yourTurn?.endOfTurn, opponentTurn?.endOfTurn]).toEqual([false, true]);
  });
});
