import { QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { loadTestCatalog } from '../../test/catalog';
import { queryClient } from '../queries';
import { useSettings } from '../stores/settings';
import { CaptureScene } from './CaptureScene';

/**
 * Tokens as a real server sent them (the `tokens` board scenario): a token copy of Grizzly Bears and two Soldier
 * tokens, the turn they were made and a turn later.
 */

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

async function board(step: number, id = 'tokens') {
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/dev/capture?id=${id}&step=${step}`]}><CaptureScene /></MemoryRouter>
    </QueryClientProvider>,
  );
  await act(async () => {
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(500);
  });
  const creatures = [...view.container.querySelectorAll('[data-object-id][aria-label]')]
    .filter((element) => /^(Grizzly Bears|Soldier Token)\b/.test(element.getAttribute('aria-label') ?? ''));
  const body = (element: Element) => element.querySelector('[data-hit-body]')!;
  return { ...view, creatures, body };
}

describe('tokens on the board', () => {
  test('the turn they are made, the copy and the plain tokens are summoning sick, and only the copy looks copied', async () => {
    const { creatures, body, unmount } = await board(0);
    const bears = creatures.filter((element) => element.getAttribute('aria-label')!.startsWith('Grizzly Bears'));
    const soldiers = creatures.filter((element) => element.getAttribute('aria-label')!.startsWith('Soldier Token'));
    const copy = bears.filter((element) => /copied/.test(body(element).className));
    const original = bears.filter((element) => !copy.includes(element));
    expect(copy).toHaveLength(1);
    expect(original).toHaveLength(1);
    expect(soldiers.length).toBeGreaterThan(0);
    for (const token of [...copy, ...soldiers]) {
      expect(token.getAttribute('aria-label')).toContain('summoning sick');
      expect(body(token).className).toMatch(/asleep/);
    }
    expect(soldiers.every((element) => !/copied/.test(body(element).className))).toBe(true);
    // the server sends the practice tools' cards without summoning sickness
    expect(original[0].getAttribute('aria-label')).not.toContain('summoning sick');
    expect(original[0].querySelector('[title^="Summoning sick"]')).toBeNull();
    for (const token of [...copy, ...soldiers]) expect(token.querySelector('[title^="Summoning sick"]')).toBeTruthy();
    unmount();
  });

  test('only tokens in the same state share a pile', async () => {
    // two made this turn, one older, one older and tapped with a +1/+1 counter
    const { creatures, unmount } = await board(0, 'token-piles');
    expect(creatures).toHaveLength(4);
    const badges = creatures.map((element) => element.textContent?.match(/×(\d+)/)?.[1]).filter(Boolean);
    expect(badges).toEqual(['2']);
    const piled = creatures.find((element) => /×2/.test(element.textContent ?? ''))!;
    expect(piled.getAttribute('aria-label')).toContain('summoning sick');
    unmount();
  });

  test('on a busy board, Knights and Soldiers pile only with their like, and every sick one is marked', async () => {
    const { container, unmount } = await board(0, 'busy-board');
    const named = (name: string) => [...container.querySelectorAll('[data-object-id][aria-label]')]
      .filter((element) => element.getAttribute('aria-label')!.startsWith(name));
    const badge = (element: Element) => element.textContent?.match(/×(\d+)/)?.[1];
    // two Soldiers made this turn, one older, one older, tapped and with a +1/+1 counter: only the new two pile
    expect(named('Soldier Token').map(badge).filter(Boolean)).toEqual(['2']);
    // one Knight from chapter I, one from chapter II this turn
    const knights = named('Knight Token');
    expect(knights).toHaveLength(2);
    expect(knights.map(badge).filter(Boolean)).toEqual([]);
    expect(knights.filter((element) => element.querySelector('[title^="Summoning sick"]'))).toHaveLength(1);
    // the practice tools' cards are never sick; the copy of Serra Angel made this turn is
    const angels = named('Serra Angel');
    expect(angels.map((element) => Boolean(element.querySelector('[title^="Summoning sick"]'))).sort()).toEqual([false, true]);
    unmount();
  });

  test('a turn later none of them is summoning sick, and the copy still looks copied', async () => {
    const { creatures, body, unmount } = await board(1);
    for (const creature of creatures) {
      expect(creature.getAttribute('aria-label')).not.toContain('summoning sick');
      expect(body(creature).className).not.toMatch(/asleep/);
    }
    expect(creatures.filter((element) => /copied/.test(body(element).className))).toHaveLength(1);
    unmount();
  });
});
