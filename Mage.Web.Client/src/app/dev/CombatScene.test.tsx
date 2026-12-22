import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadTestCatalog } from '../../test/catalog';
import { queryClient } from '../queries';
import { useSettings } from '../stores/settings';
import { CombatScene } from './CombatScene';

beforeEach(() => {
  vi.useFakeTimers();
  loadTestCatalog();
  useSettings.getState().update({ sound: false });
});

afterEach(() => {
  queryClient.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
});

function scene(path = '/dev/combat') {
  return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[path]}><CombatScene /></MemoryRouter></QueryClientProvider>);
}

test('every combat scene plays to its end', () => {
  const { unmount } = scene();
  const names = [...screen.getByTestId('combat-scenes').querySelectorAll('button')].map((button) => button.textContent ?? '');
  expect(names.length).toBeGreaterThan(5);
  for (const name of names) {
    act(() => screen.getByRole('button', { name }).click());
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByTestId('combat-scenes')).toBeTruthy();
  }
  unmount();
});

test('a linked scene opens chosen and plays', () => {
  const { container, unmount } = scene('/dev/combat?scene=Lethal');
  expect(screen.getByRole('button', { name: 'Lethal' }).style.fontWeight).toBe('700');
  act(() => vi.advanceTimersByTime(1_000));
  expect(container.querySelector('[data-object-id="bronto"]')).toBeTruthy();
  unmount();
});
