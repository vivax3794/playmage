import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DevScreen } from './DevScreen';

describe('DevScreen', () => {
  it('links each dev page and its scenes', () => {
    render(<MemoryRouter><DevScreen /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Board' }).getAttribute('href')).toBe('/dev/board');
    expect(screen.getByRole('link', { name: 'Gallery of generated cards' }).getAttribute('href')).toBe('/dev/board?gallery=260');
    expect(screen.getByRole('link', { name: 'Two blockers + trample' }).getAttribute('href')).toBe('/dev/combat?scene=Two%20blockers%20%2B%20trample');
  });
});
