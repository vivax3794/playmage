// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { useDecks } from '../stores/decks';
import { usePlay } from '../stores/play';
import { GuideScreen } from './GuideScreen';

function renderGuide() {
  return render(
    <MemoryRouter initialEntries={['/guide']}>
      <GuideScreen />
    </MemoryRouter>,
  );
}

describe('GuideScreen (#468)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test('shows core gameplay basics and switches to the formats tab', () => {
    renderGuide();

    expect(screen.getByRole('heading', { name: 'How to play & formats' })).toBeTruthy();
    expect(screen.getByText('Turn structure')).toBeTruthy();
    expect(screen.getByText('The stack & timing')).toBeTruthy();
    expect(screen.getByText('Returning after a long break?')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Formats explained' }));
    expect(screen.getByText('Standard')).toBeTruthy();
    expect(screen.getByText('Pioneer')).toBeTruthy();
    expect(screen.getByText('Modern')).toBeTruthy();
    expect(screen.getByText('Commander (EDH)')).toBeTruthy();
    expect(screen.getByText('Draft & Sealed (Limited)')).toBeTruthy();
  });

  test('offers only the guided first game, and starts it on click', () => {
    useDecks.setState({ loaded: true, selectedId: 'starter:ajani.dck', saved: [], starters: [], metaDecks: [] });
    const playVsAi = vi.fn().mockResolvedValue(undefined);
    usePlay.setState({ phase: 'idle', playVsAi });

    renderGuide();
    const section = screen.getByRole('region', { name: 'Learn by playing' });
    expect(section.querySelectorAll('button')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Start guided game' }));
    expect(playVsAi).toHaveBeenCalledWith('starter:ajani.dck', { guided: true });
  });
});
