import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BOARD_SCENARIOS, SCENARIO_TOPICS } from '../../core/headless/boardScenarios';
import { DevScreen } from './DevScreen';

describe('DevScreen', () => {
  it('links each dev page and its scenes', () => {
    render(<MemoryRouter><DevScreen /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Board' }).getAttribute('href')).toBe('/dev/board');
    expect(screen.getByRole('link', { name: 'Gallery of generated cards' }).getAttribute('href')).toBe('/dev/board?gallery=260');
    expect(screen.getByRole('link', { name: 'Two blockers + trample' }).getAttribute('href')).toBe('/dev/combat?scene=Two%20blockers%20%2B%20trample');
  });

  it('lists every server board scenario under one topic', () => {
    render(<MemoryRouter><DevScreen /></MemoryRouter>);
    const listed = SCENARIO_TOPICS.flatMap((topic) => topic.ids);
    expect([...listed].sort()).toEqual(BOARD_SCENARIOS.map((scenario) => scenario.id).sort());
    expect(screen.getByRole('heading', { name: 'Tokens and piles' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Made this turn: summoning sick' }).getAttribute('href')).toBe('/dev/capture?id=tokens&step=0');
  });
});
