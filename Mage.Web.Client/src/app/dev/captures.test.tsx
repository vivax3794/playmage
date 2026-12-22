import { QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardView, GameView } from '../../protocol/generated/views';
import { splitRules } from '../../core/game/glossary';
import type { ScenarioCaptures } from '../../core/headless/scenarioRunner';
import { loadTestCatalog } from '../../test/catalog';
import { useMatchUi } from '../match/matchUi';
import { queryClient } from '../queries';
import { useSettings } from '../stores/settings';
import { CaptureScene } from './CaptureScene';

/** Every board a real server sent (saved by the board scenarios) draws, and every card and ability on it zooms. */

const FILES = import.meta.glob<ScenarioCaptures>('./captures/*.json', { import: 'default', eager: true });

beforeEach(() => {
  vi.useFakeTimers();
  loadTestCatalog();
  useSettings.getState().update({ sound: false, hoverZoom: true });
  // the zoom shows only for the card under the pointer
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':hover' ? true : matches.call(this, selector);
  });
});

afterEach(() => {
  useMatchUi.getState().setZoom(null);
  queryClient.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function objects(view: GameView): CardView[] {
  return [
    ...(view.players ?? []).flatMap((player) => Object.values(player.battlefield ?? {})),
    ...Object.values(view.stack ?? {}),
    ...Object.values(view.myHand ?? {}),
  ];
}

describe('captured boards', () => {
  test('there are captures to check', () => {
    expect(Object.keys(FILES).length).toBeGreaterThan(0);
  });

  test("an opponent's face-down permanent zooms as a card back", async () => {
    const { container, unmount } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dev/capture?id=planeswalker&step=0']}><CaptureScene /></MemoryRouter>
      </QueryClientProvider>,
    );
    await act(async () => {
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(500);
    });
    const anchor = container.querySelector('[data-object-id]')!;
    const card = { id: anchor.getAttribute('data-object-id')!, name: '', faceDown: true, cardTypes: ['CREATURE'], power: '2', toughness: '2' } as CardView;
    act(() => useMatchUi.getState().setZoom({ card, x: 400, y: 300, anchor }));
    act(() => vi.advanceTimersByTime(400));
    expect(container.querySelector('[class*="zoom"][aria-hidden="true"] [data-back]')).toBeTruthy();
    unmount();
  });

  for (const [file, scenario] of Object.entries(FILES)) {
    scenario.captures.forEach((capture, step) => {
      test(`${scenario.id}: ${capture.label}`, async () => {
        const { container, unmount } = render(
          <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={[`/dev/capture?id=${scenario.id}&step=${step}`]}><CaptureScene /></MemoryRouter>
          </QueryClientProvider>,
        );
        await act(async () => {
          await vi.dynamicImportSettled();
          await vi.advanceTimersByTimeAsync(500);
        });
        const shown = objects(capture.view).filter((card) => card.id && container.querySelector(`[data-object-id="${CSS.escape(card.id)}"]`));
        expect(shown.length, `${file}: nothing drawn`).toBeGreaterThan(0);
        for (const card of shown) {
          const anchor = container.querySelector(`[data-object-id="${CSS.escape(card.id!)}"]`)!;
          act(() => useMatchUi.getState().setZoom({ card, x: 400, y: 300, anchor }));
          act(() => vi.advanceTimersByTime(400));
          const zoom = container.querySelector('[class*="zoom"][aria-hidden="true"]');
          expect(zoom, `${scenario.id}: ${card.name} never zoomed`).toBeTruthy();
          // what the server says of its situation always reaches the player
          for (const line of splitRules(card).state) expect(zoom!.textContent, `${card.name}: "${line}"`).toContain(line);
        }
        unmount();
      });
    });
  }
});
