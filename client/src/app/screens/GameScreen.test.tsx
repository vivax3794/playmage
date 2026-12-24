// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, test } from 'vitest';
import { useEvents } from '../stores/events';
import { GameScreen } from './GameScreen';

function openMissingGame() {
  render(
    <MemoryRouter initialEntries={['/game/nope']}>
      <Routes>
        <Route path="/game/:gameId" element={<GameScreen />} />
        <Route path="/tables" element={<p>Tables screen</p>} />
        <Route path="/event/:eventId" element={<p>Event screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('GameScreen', () => {
  afterEach(() => {
    cleanup();
    useEvents.setState({ currentTournamentId: null });
  });

  test("a game that isn't open here leads back to Tables", () => {
    openMissingGame();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Tables' }));
    expect(screen.getByText('Tables screen')).toBeTruthy();
  });

  test("a game of an event that isn't open here leads back to the event", () => {
    useEvents.setState({ currentTournamentId: 'e1' });
    openMissingGame();
    fireEvent.click(screen.getByRole('button', { name: 'Back to the event' }));
    expect(screen.getByText('Event screen')).toBeTruthy();
  });
});
