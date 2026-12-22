import { QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadTestCatalog } from '../../test/catalog';
import { queryClient } from '../queries';
import { useSettings } from '../stores/settings';
import { BoardScene } from './BoardScene';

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

test('the pumped bear carries a +1/+1 counter, labelled as the game labels it', () => {
  const { container, unmount } = render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/dev/board']}><BoardScene /></MemoryRouter></QueryClientProvider>);
  act(() => vi.advanceTimersByTime(500));
  const bear = container.querySelector('[data-object-id="bears2"]');
  expect(bear?.textContent).toContain('+1/+1');
  expect(bear?.textContent).not.toContain('p1p1');
  unmount();
});
